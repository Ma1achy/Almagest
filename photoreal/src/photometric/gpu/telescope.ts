import type { Lease } from './context';
import { ghostPupil } from '../observe/artefacts';
import shader from '../../shaders/photometric/telescope.wgsl?raw';
import records from '../../shaders/photometric/scene-buffers.wgsl?raw';
import { resolveWgslModule } from './wgsl-modules';
import { computeCameraPixelScaleArcsec } from '../camera-optics';
import {
  telescopeKernels,
  type Kernel,
  type OpticalGrid,
  integralImage,
  transformSize,
  kernelBlocks,
} from '../observe/psf';
import { POINT_SOURCE_BYTES, type PointSourceBuffer } from './scene-buffers';

const stages = [
  'pinhole',
  'rows',
  'columns',
  'finish',
  'separate',
  'isolateRaster',
  'spectra',
  'accumulate',
  'inverseColumns',
  'splitReflection',
  'reflectPupil',
] as const;
type Call = [(typeof stages)[number], number, number, number];
type Block = { dx: number; dy: number; transfer: GPUBuffer };
type Job = { layer: number; group: GPUBindGroup; offset: number; calls: Call[] };

function coreSigma({ flux, radius }: Kernel) {
  const n = 2 * radius + 1, reach = Math.min(radius, 3);
  let sum = 0, moment = 0;
  for (let y = -reach; y <= reach; y++)
    for (let x = -reach; x <= reach; x++) {
      const f = flux[(y + radius) * n + x + radius]!;
      sum += f;
      moment += f * x * x;
    }
  return Math.sqrt(Math.max(moment / Math.max(sum, 1e-30) - 1 / 12, 0));
}

// Scene and result are separate so each tile sees the same unfiltered halo.
// Keep transfer functions and dispatch plans resident across camera motion.
export class TelescopePass {
  readonly scene: GPUTexture;
  readonly result: GPUBuffer;
  private readonly input: GPUBuffer;
  private readonly stride: number;
  private readonly layout: GPUBindGroupLayout;
  private readonly pipelines: GPUComputePipeline[];
  private buffers: GPUBuffer[] = [];
  private jobs: Job[] = [];
  private key = '';
  private readonly pupils = new Map<string, Float32Array>();
  private points?: GPUBuffer;
  private pointGroup?: GPUBindGroup;
  private readonly pointParams: GPUBuffer;
  private readonly pointLayout: GPUBindGroupLayout;
  private readonly deposit: GPUComputePipeline;
  private readonly mergeDeposits: GPUComputePipeline;
  private deposits?: GPUBuffer;
  private rasterBindings?: GPUBuffer[];
  private raster?: GPUBuffer;
  private rasterGroup?: GPUBindGroup;
  private count = 0;
  private layers = 0;
  /** Gaussian sigma (px) of the middle band's PSF core, before pixel
   * integration: the second moment within 3 px less the pixel box. */
  coreSigmaPx = 0;

  constructor(
    private device: GPUDevice,
    readonly width: number,
    readonly height: number,
    lease?: Lease,
  ) {
    const pipeline = (descriptor: GPUComputePipelineDescriptor) => {
      const create = () => device.createComputePipeline(descriptor);
      return lease ? lease.scope(`Telescope pipeline ${descriptor.compute.entryPoint}`, create) : create();
    };
    this.pointParams = device.createBuffer({
      size: 192,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.stride = Math.ceil(width / 16) * 16;
    this.scene = device.createTexture({
      size: [width, height],
      format: 'rgba32float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
    this.input = device.createBuffer({
      size: this.stride * height * 16,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.STORAGE,
    });
    this.result = device.createBuffer({ size: width * height * 16, usage: GPUBufferUsage.STORAGE });
    const module = device.createShaderModule({
      code: resolveWgslModule('telescope.wgsl', {
        'telescope.wgsl': shader,
        'scene-buffers.wgsl': records,
      }),
    });
    this.layout = device.createBindGroupLayout({
      entries: Array.from({ length: 9 }, (_, binding) => ({
        binding,
        visibility: GPUShaderStage.COMPUTE,
        buffer: {
          type:
            binding === 0
              ? 'uniform'
              : binding <= 3 || binding === 8
                ? 'storage'
                : 'read-only-storage',
          hasDynamicOffset: binding === 0,
        },
      })),
    });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [this.layout] });
    this.pipelines = stages.map((entryPoint) =>
      pipeline({ layout, compute: { module, entryPoint } }),
    );

    // A separate layout keeps the FFT within the eight-storage-buffer limit.
    this.pointLayout = device.createBindGroupLayout({
      entries: [0, 1, 7, 9].map((binding) => ({
        binding,
        visibility: GPUShaderStage.COMPUTE,
        buffer: { type: binding === 0 ? 'uniform' : binding === 7 ? 'read-only-storage' : 'storage' },
      })),
    });
    const pointLayout = device.createPipelineLayout({ bindGroupLayouts: [this.pointLayout] });
    const pointPipeline = (entryPoint: string) =>
      pipeline({ layout: pointLayout, compute: { module, entryPoint } });
    this.deposit = pointPipeline('deposit');
    this.mergeDeposits = pointPipeline('mergeDeposits');
  }

  destroy() {
    this.pupils.clear();
    this.pointParams.destroy();
    this.deposits?.destroy();
    this.scene.destroy();
    this.input.destroy();
    this.result.destroy();
    for (const buffer of this.buffers) buffer.destroy();
  }

  // Both inputs must be integrated flux per grid cell. G4/S must deduct the
  // records from the diffuse population before supplying a non-empty list.
  prepare(grid: OpticalGrid, points?: PointSourceBuffer, ghost = false) {
    const {
      camera,
      survey: { bandIds: bands, wavelengthsUm: wavelengths },
    } = grid;
    const { device, width, height } = this;
    const scale = grid.pixelScaleArcsec ?? computeCameraPixelScaleArcsec(camera);
    if (
      points &&
      (!Number.isSafeInteger(points.count) ||
        points.count < 0 ||
        points.count > device.limits.maxComputeWorkgroupsPerDimension * 64 ||
        !Number.isFinite(points.pixelScaleArcsec) ||
        points.bandIds.some((id, i) => bands[i] !== id) ||
        Math.abs(points.pixelScaleArcsec / scale - 1) > 1e-6 ||
        points.count * POINT_SOURCE_BYTES > points.records.size)
    )
      throw new Error('Point list does not match the native scene grid');
    const key = JSON.stringify([
      ghost,
      grid.bypass,
      camera.presetId,
      camera.aureoleCorePx,
      camera.aureoleEnergyFrac,
      camera.apertureDiameterM,
      scale,
      camera.spiderVanes,
      camera.apertureShape,
      camera.centralObstructionRatio,
      camera.mirrorPadCount,
      camera.wavefrontRmsNm,
      camera.filterFracBandwidth,
      camera.seeingFwhmArcsec,
      wavelengths,
      grid.supplements?.map(({ wavelengths, narrow }) => [wavelengths, narrow]),
    ]);
    if (key === this.key) return this.preparePoints(points);
    this.key = '';
    for (const buffer of this.buffers) buffer.destroy();
    this.buffers = [];
    this.jobs = [];

    const allocate = (size: number, usage = GPUBufferUsage.STORAGE) => {
      if (size > device.limits.maxBufferSize ||
          ((usage & GPUBufferUsage.STORAGE) && size > device.limits.maxStorageBufferBindingSize)) {
        throw new RangeError('Telescope buffer exceeds the graphics budget');
      }
      const buffer = device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST });
      this.buffers.push(buffer);
      return buffer;
    };
    const upload = (data: Float32Array<ArrayBuffer>) => {
      const buffer = allocate(data.byteLength);
      device.queue.writeBuffer(buffer, 0, data);
      return buffer;
    };
    this.layers = grid.supplements?.length ?? 0;
    const dummy = allocate(POINT_SOURCE_BYTES);
    const isolated = allocate(this.layers ? width * height * 16 : 16);
    const kernels = telescopeKernels(grid, Math.max(width, height) - 1, this.pupils);
    this.coreSigmaPx = coreSigma(kernels[Math.min(1, kernels.length - 1)]!);
    // The ideal 3x3 transfer fits in the direct pass on every GPU tier.
    const r = camera.virtualCamera ? 0 : kernels[0]!.radius;
    const n = transformSize(r);
    const wide = r > n / 4;
    const step = wide ? n / 2 : n - 2 * r;
    const tiles = Math.ceil(width / step);
    const outputs = tiles * Math.ceil(height / step);
    // A source tile starts a quarter-transform before its output. Include
    // negative origins and the trailing partial tile when their halos overlap.
    const sourceTiles = wide ? 1 + Math.ceil((width + n / 4) / step) : tiles;
    const sources = wide ? sourceTiles * (1 + Math.ceil((height + n / 4) / step)) : outputs;
    const bytes = (n / 2 + 1) * n * 8;
    const channels = wide ? 1 : 3;
    // At most 24 wide tiles fit in 100 MiB. Their source/output pairs
    // occupy six vec4s in the dynamic uniform, below the 256-byte stride.
    const capacity = Math.min(
      sources,
      wide ? 24 : sources,
      Math.floor(Math.min(device.limits.maxStorageBufferBindingSize ?? Infinity, (wide ? 100 : 32) * 1024 * 1024) / (channels * bytes)),
    );
    const scratch = allocate(r ? capacity * channels * bytes : 16);
    const acc = wide ? allocate(Math.min(capacity, outputs) * bytes) : isolated;
    const roots = upload(
      Float32Array.from({ length: n }, (_, i) => {
        const angle = (-2 * Math.PI * Math.floor(i / 2)) / n;
        return i % 2 ? Math.sin(angle) : Math.cos(angle);
      }),
    );
    const params: number[][] = [];
    const jobs: { layer: number; resources: GPUBuffer[]; index: number; calls: Call[] }[] = [];
    const cache = new Map<Kernel, { sums: GPUBuffer; blocks: Block[] }>();
    const firstBand = [true, true, true];
    for (let layer = 0; layer <= this.layers; layer++) {
      const header = [width, height, 0, 0, 0, 0, n, 0, r, 0, 0, this.stride, layer, this.layers];
      if (!r && !grid.bypass && camera.virtualCamera) {
        const weights = kernels.slice(3*layer,3*layer+3).flatMap(k => [k.flux[1]!, k.flux[0]!]);
        header.push(...new Int32Array(Float32Array.from(weights).buffer));
      }
      // Separation must finish before depositing points.
      const control = (stage: 'separate' | 'pinhole') => {
        jobs.push({
          layer,
          resources: [dummy, dummy, isolated],
          index: params.length,
          calls: [[stage, Math.ceil(width / 8), Math.ceil(height / 8), 1]],
        });
      };
      if (this.layers) control('separate');
      if (!r) control('pinhole');
      params.push(header);
      if (!r) continue;
      for (let band = 0; band < 3; band += channels) {
        // A missing mix term has an all-zero LUT and supplements never
        // receive sky or in-scattering. Initialise on the first live layer.
        if (wide && grid.supplements?.[layer]?.wavelengths[band] === 0) continue;
        const k = kernels[3 * layer + band]!;
        let plan = wide ? cache.get(k) : undefined;
        if (!plan) {
          if (wide) {
            const blocks: Block[] = [];
            for (const { cx, cy, otf } of kernelBlocks(k, width, height, n))
              blocks.push({ dx: cx / step, dy: cy / step, transfer: upload(otf) });
            plan = { sums: upload(Float32Array.from(integralImage(k))), blocks };
            cache.set(k, plan);
          } else {
            const side = 2 * r + 2;
            const tables = new Float32Array(3 * side * side);
            const spectra = new Float32Array((3 * bytes) / 4);
            for (let c = 0; c < 3; c++) {
              const kernel = kernels[3 * layer + c]!;
              tables.set(integralImage(kernel), c * side * side);
              for (const block of kernelBlocks(kernel, width, height, n))
                spectra.set(block.otf, (c * bytes) / 4);
            }
            plan = { sums: upload(tables), blocks: [{ dx: 0, dy: 0, transfer: upload(spectra) }] };
          }
        }
        const { blocks, sums } = plan;
        for (let out = 0; out < outputs; out += capacity) {
          const batch = Math.min(capacity, outputs - out);
          for (
            let start = wide ? 0 : out;
            start < (wide ? sources : out + batch);
            start += capacity
          ) {
            const count = Math.min(capacity, sources - start);
            const push = (
              block: Block,
              calls: Call[],
              initialise = false,
              pairs: number[] = [],
            ) => {
              jobs.push({
                layer,
                resources: [block.transfer, sums, acc],
                index: params.length,
                calls,
              });
              params.push([
                width,
                height,
                start,
                out,
                0,
                0,
                n,
                band,
                r,
                Number(firstBand[band]),
                0,
                this.stride,
                layer,
                this.layers,
                step,
                tiles,
                sourceTiles,
                count,
                wide ? step + n / 4 : r,
                batch,
                Number(initialise),
                0,
                0,
                0,
                ...pairs,
              ]);
            };
            const forward: Call = ['rows', n, count, channels];
            const finish: Call = ['finish', step, batch, channels];
            if (!wide) {
              push(blocks[0]!, [forward, ['columns', n / 2 + 1, count, channels], finish]);
              continue;
            }
            push(blocks[0]!, [forward, ['spectra', n / 2 + 1, count, 1]]);
            for (const [i, block] of blocks.entries()) {
              // Cull empty shifts on the CPU once, instead of testing them
              // independently at every frequency in every frame.
              const initialise = start === 0 && i === 0;
              const pairs: number[] = [];
              for (let dst = 0; dst < batch; dst++) {
                const tile = out + dst;
                const x = (tile % tiles) + 1 - block.dx;
                const y = Math.floor(tile / tiles) + 1 - block.dy;
                const src = y * sourceTiles + x - start;
                if (x >= 0 && x < sourceTiles && src >= 0 && src < count)
                  pairs.push(dst * 256 + src);
                else if (initialise) pairs.push(dst * 256 + 255);
              }
              if (pairs.length)
                push(
                  block,
                  [['accumulate', Math.ceil(bytes / (8 * 128)), pairs.length, 1]],
                  initialise,
                  pairs,
                );
            }
            if (start + count === sources)
              push(blocks[0]!, [['inverseColumns', n / 2 + 1, batch, 1], finish]);
          }
        }
        firstBand[band] = false;
      }
    }
    if (ghost) {
      const pupil = ghostPupil(camera, Math.max(8, Math.round(Math.min(width, height) * 0.036)));
      const side = Math.sqrt(pupil.length);
      // Keep the coating response tied to wavelength when readback and
      // presentation pack the same filters in opposite orders.
      const reflection = new Float32Array(3 + pupil.length);
      reflection.set(wavelengths.map((um) => 0.012 + 0.068 / (1 + (um / 0.56) ** 4)));
      reflection.set(pupil, 3);
      jobs.push({
        layer: this.layers,
        resources: [allocate(16), upload(reflection), isolated],
        index: params.length,
        calls: [
          ['splitReflection', 1, 1, 1],
          ['reflectPupil', Math.ceil(side / 8), Math.ceil(side / 8), 1],
        ],
      });
      params.push([width, height, 0, 0, side]);
    }
    const alignment = device.limits.minUniformBufferOffsetAlignment;
    const stride = Math.ceil(192 / alignment) * alignment;
    const data = new Int32Array((params.length * stride) / 4);
    params.forEach((words, i) => data.set(words, (i * stride) / 4));
    const uniforms = allocate(data.byteLength, GPUBufferUsage.UNIFORM);
    device.queue.writeBuffer(uniforms, 0, data);
    const groups = new Map<GPUBuffer, GPUBindGroup>();
    for (const {
      layer,
      resources: [transfer, sums, target],
      index,
      calls,
    } of jobs) {
      let group = groups.get(transfer!);
      if (!group) {
        group = this.bind([
          uniforms,
          this.input,
          this.result,
          scratch,
          transfer!,
          sums!,
          roots,
          dummy,
          target!,
        ]);
        groups.set(transfer!, group);
      }
      this.jobs.push({ layer, group, offset: index * stride, calls });
    }
    this.rasterBindings = [
      uniforms,
      this.input,
      this.result,
      scratch,
      dummy,
      dummy,
      roots,
      dummy,
      isolated,
    ];
    this.raster = undefined;
    this.rasterGroup = undefined;
    this.preparePoints(points);
    this.key = key;
  }

  private bind(buffers: GPUBuffer[]) {
    return this.device.createBindGroup({
      layout: this.layout,
      entries: buffers.map((buffer, binding) => ({
        binding,
        resource: { buffer, size: binding === 0 ? 192 : undefined },
      })),
    });
  }

  // Changing a point list must not invalidate the optical transfer cache.
  private preparePoints(points?: PointSourceBuffer) {
    const records = points?.count ? points.records : undefined;
    if (records !== this.points) {
      this.points = records;
      this.pointGroup = undefined;
      if (records) {
        if (this.width * this.height * 36 > this.device.limits.maxStorageBufferBindingSize ||
            records.size > this.device.limits.maxStorageBufferBindingSize) {
          throw new RangeError('Point deposits exceed the graphics budget');
        }
        // Three Q64.32 triples per pixel. WebGPU zeroes new
        // storage and mergeDeposits clears it before the next point list.
        this.deposits ??= this.device.createBuffer({
          size: this.width * this.height * 9 * Uint32Array.BYTES_PER_ELEMENT,
          usage: GPUBufferUsage.STORAGE,
        });
        this.pointGroup = this.device.createBindGroup({
          layout: this.pointLayout,
          entries: [
            { binding: 0, resource: { buffer: this.pointParams } },
            { binding: 1, resource: { buffer: this.input } },
            { binding: 7, resource: { buffer: records } },
            { binding: 9, resource: { buffer: this.deposits } },
          ],
        });
      }
    }
    if (this.count !== (points?.count ?? 0)) {
      this.count = points?.count ?? 0;
      this.device.queue.writeBuffer(
        this.pointParams,
        0,
        new Uint32Array([this.width, this.height, 0, 0, 0, 0, 0, 0, 0, 0, this.count, this.stride]),
      );
    }
  }

  private depositPoints(pass: GPUComputePassEncoder) {
    if (!this.pointGroup) return;
    pass.setBindGroup(0, this.pointGroup);
    pass.setPipeline(this.deposit);
    pass.dispatchWorkgroups(Math.ceil(this.count / 64));
    pass.setPipeline(this.mergeDeposits);
    pass.dispatchWorkgroups(Math.ceil(this.width / 8), Math.ceil(this.height / 8));
  }

  encode(
    enc: GPUCommandEncoder,
    timestampWrites?: GPUComputePassTimestampWrites,
    layer = this.layers,
    raster?: GPUBuffer,
  ) {
    if (raster) {
      if (this.raster !== raster) {
        const buffers = this.rasterBindings!.slice();
        buffers[4] = raster;
        this.rasterGroup = this.bind(buffers);
        this.raster = raster;
      }
    } else
      enc.copyTextureToBuffer(
        { texture: this.scene },
        { buffer: this.input, bytesPerRow: this.stride * 16 },
        [this.width, this.height],
      );
    const pass = enc.beginComputePass({ label: 'Telescope PSF', timestampWrites });
    if (!this.layers) this.depositPoints(pass);
    for (const job of this.jobs) {
      if (job.layer !== layer) continue;
      const direct = raster && job.calls[0]?.[0] === 'separate';
      pass.setBindGroup(0, direct ? this.rasterGroup! : job.group, [job.offset]);
      for (const [stage, x, y, z] of job.calls) {
        pass.setPipeline(this.pipelines[stages.indexOf(direct ? 'isolateRaster' : stage)]!);
        pass.dispatchWorkgroups(x, y, z);
      }
      if (job.calls[0]?.[0] === 'separate' && layer === this.layers) this.depositPoints(pass);
    }
    pass.end();
  }
}

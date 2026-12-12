import shader from '../../shaders/photometric/telescope.wgsl?raw';
import records from '../../shaders/photometric/scene-buffers.wgsl?raw';
import { resolveWgslModule } from './wgsl-modules';
import { computeCameraPixelScaleArcsec } from '../camera-optics';
import {
  telescopeKernels,
  type Kernel,
  type OpticalGrid,
  integralImage,
  kernelBlocks,
} from '../observe/psf';
import { POINT_SOURCE_BYTES, type PointSourceBuffer } from './scene-buffers';

type Job = { layer: number; group: GPUBindGroup; offset: number; n: number };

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
  private points?: GPUBuffer;
  private count = 0;
  private layers = 0;

  constructor(
    private device: GPUDevice,
    readonly width: number,
    readonly height: number,
  ) {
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
    this.pipelines = ['deposit', 'pinhole', 'rows', 'columns', 'finish', 'separate'].map(
      (entryPoint) => device.createComputePipeline({ layout, compute: { module, entryPoint } }),
    );
  }

  destroy() {
    this.scene.destroy();
    this.input.destroy();
    this.result.destroy();
    for (const buffer of this.buffers) buffer.destroy();
  }

  // Both inputs must be integrated flux per grid cell. G4/S must deduct the
  // records from the diffuse population before supplying a non-empty list.
  prepare(grid: OpticalGrid, points?: PointSourceBuffer) {
    const {
      camera,
      survey: { bandIds: bands, wavelengthsUm: wavelengths },
    } = grid;
    const { device, width, height } = this;
    const scale = computeCameraPixelScaleArcsec(camera);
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
      points?.count,
    ]);
    if (key === this.key && this.points === (points?.count ? points.records : undefined)) return;
    this.key = '';
    for (const buffer of this.buffers) buffer.destroy();
    this.buffers = [];
    this.jobs = [];
    this.points = points?.count ? points.records : undefined;
    this.count = points?.count ?? 0;
    const allocate = (size: number, usage = GPUBufferUsage.STORAGE) => {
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
    const scratch = allocate(1024 * 1024 * 8);
    const dummy = allocate(POINT_SOURCE_BYTES);
    const isolated = allocate(this.layers ? width * height * 16 : 16);
    const params: number[][] = [];
    const groups = [];
    // F657N feeds all three display channels. Share its transfer and
    // edge integrals even though the extinction in each channel differs.
    const transfers = new Map<
      Kernel,
      { n: number; cx: number; cy: number; first: boolean; resources: GPUBuffer[] }[]
    >();
    function transferFor(k: Kernel) {
      const cached = transfers.get(k);
      if (cached) return cached;
      const entries = [];
      const sums = upload(Float32Array.from(integralImage(k)));
      const blocks = kernelBlocks(k, width, height);
      for (const { n, cx, cy, otf, first } of blocks) {
        const roots = Float32Array.from({ length: n }, (_, i) => {
          const angle = (-2 * Math.PI * Math.floor(i / 2)) / n;
          return i % 2 ? Math.sin(angle) : Math.cos(angle);
        });
        entries.push({ n, cx, cy, first, resources: [upload(otf), sums, upload(roots)] });
      }
      transfers.set(k, entries);
      return entries;
    }
    for (const [index, k] of telescopeKernels(grid, Math.max(width, height) - 1).entries()) {
      const layer = Math.floor(index / 3);
      const b = index % 3;
      if (camera.presetId === 'ideal_space') {
        groups.push({ layer, resources: [dummy, dummy, dummy], start: 0, n: 0 });
        params.push([width, height, 0, 0, 0, 0, 0, 0, 0, 0, this.count, this.stride]);
        break;
      }

      for (const { n, cx, cy, first, resources } of transferFor(k)) {
        groups.push({ layer, resources, start: params.length, n });
        for (let y = 0; y < height; y += n / 2)
          for (let x = 0; x < width; x += n / 2)
            if (
              x - cx - n / 4 < width &&
              y - cy - n / 4 < height &&
              x - cx + (3 * n) / 4 > 0 &&
              y - cy + (3 * n) / 4 > 0
            )
              params.push([
                width,
                height,
                x,
                y,
                cx,
                cy,
                n,
                b,
                k.radius,
                Number(first && layer === 0),
                this.count,
                this.stride,
                layer,
                this.layers,
              ]);
      }
    }
    const alignment = device.limits.minUniformBufferOffsetAlignment;
    const step = Math.ceil(64 / alignment) * alignment;
    const data = new Int32Array((params.length * step) / 4);
    params.forEach((words, i) => data.set(words, (i * step) / 4));
    const uniforms = allocate(data.byteLength, GPUBufferUsage.UNIFORM);
    device.queue.writeBuffer(uniforms, 0, data);
    for (const [i, { layer, resources, start, n }] of groups.entries()) {
      const group = device.createBindGroup({
        layout: this.layout,
        entries: [
          uniforms,
          this.input,
          this.result,
          scratch,
          ...resources,
          this.points ?? dummy,
          isolated,
        ].map((buffer, binding) => ({
          binding,
          resource: { buffer, size: binding === 0 ? 64 : undefined },
        })),
      });
      for (let j = start; j < (groups[i + 1]?.start ?? params.length); j++)
        this.jobs.push({ layer, group, n, offset: j * step });
    }
    this.key = key;
  }

  encode(
    enc: GPUCommandEncoder,
    timestampWrites?: GPUComputePassTimestampWrites,
    layer = this.layers,
  ) {
    enc.copyTextureToBuffer(
      { texture: this.scene },
      { buffer: this.input, bytesPerRow: this.stride * 16 },
      [this.width, this.height],
    );
    const pass = enc.beginComputePass({ label: 'Telescope PSF', timestampWrites });
    let first = true;
    for (const { group, n, offset, layer: target } of this.jobs) {
      if (target !== layer) continue;
      pass.setBindGroup(0, group, [offset]);
      if (first && this.layers) {
        pass.setPipeline(this.pipelines[5]!);
        pass.dispatchWorkgroups(Math.ceil(this.width / 8), Math.ceil(this.height / 8));
      }
      if (first && layer === this.layers && this.count) {
        pass.setPipeline(this.pipelines[0]!);
        pass.dispatchWorkgroups(Math.ceil(this.count / 64));
      }
      first = false;
      if (!n) {
        pass.setPipeline(this.pipelines[1]!);
        pass.dispatchWorkgroups(Math.ceil(this.width / 8), Math.ceil(this.height / 8));
        continue;
      }
      for (let i = 2; i <= 4; i++) {
        pass.setPipeline(this.pipelines[i]!);
        pass.dispatchWorkgroups(i === 4 ? n / 2 : n);
      }
    }
    pass.end();
  }
}

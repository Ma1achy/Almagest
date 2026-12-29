import type { Lease } from './context';
import { ghostPupil } from '../observe/artefacts';
import shader from '../../shaders/photometric/telescope.wgsl?raw';
import records from '../../shaders/photometric/scene-buffers.wgsl?raw';
import { resolveWgslModule } from './wgsl-modules';
import { computeCameraPixelScaleArcsec } from '../camera-optics';
import type { OpticalGrid } from '../observe/psf';
import { buildTransferPlan, type TransferPlan } from './telescope-plan';
import { deviceMemoryBudget } from './memory-budget';
import { POINT_SOURCE_BYTES, type PointSourceBuffer } from './scene-buffers';

const stages = [
  'pinhole',
  'rows',
  'columns',
  'finish',
  'separate',
  'isolateRaster',
  'spectra',
  'gather',
  'inverseColumns',
  'splitReflection',
  'reflectPupil',
  'decimate',
  'upsample',
  'rows3',
  'finish3',
] as const;
type Call = [(typeof stages)[number], number, number, number];
type Block = { dx: number; dy: number; transfer: GPUBuffer };
// Shifted kernels packed into shared transfer buffers for the fused gather.
type Group = { first: number; count: number; transfer: GPUBuffer };
type Job = { layer: number; group: GPUBindGroup; offset: number; calls: Call[] };
type Planes = [scene: GPUBuffer, result: GPUBuffer];
type Prefetch = { parts: unknown[]; at: number; step: number };
// CPU copies of recent transfer plans. One wide HST plan is about 80 MiB.
// A sixteenth of the memory budget: 256 MiB on a 4 GB desktop budget, 96 MiB
// on a phone.
const PLAN_CACHE_BYTES = Math.min(256 << 20, deviceMemoryBudget().budgetBytes / 16);

// Scene and result are separate so each tile sees the same unfiltered halo.
// Keep transfer functions and dispatch plans resident across camera motion.
export class TelescopePass {
  // Direct display frames never render to the intermediate scene texture.
  private target?: GPUTexture;
  get scene() {
    return this.target ??= this.device.createTexture({
      size: [this.width, this.height],
      format: 'rgba32float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
  }

  releaseScene() {
    this.target?.destroy();
    this.target = undefined;
  }
  readonly result: GPUBuffer;
  // Film bypasses the telescope. Its transient passes may borrow both
  // planes until the next telescope dispatch, including row padding.
  readonly input: GPUBuffer;
  private readonly stride: number;
  private readonly layout: GPUBindGroupLayout;
  private readonly pipelinesFor: (n: number) => GPUComputePipeline[];
  private pipelines: GPUComputePipeline[] = [];
  private buffers: GPUBuffer[] = [];
  // Work buffers keyed by role and size. A new plan of the same shape,
  // such as the next zoom step, keeps them instead of reallocating.
  private pool = new Map<string, GPUBuffer>();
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
  private family = '';
  private kernelScale = 0;
  private readonly plans = new Map<string, TransferPlan>();
  private planBytes = 0;
  private worker?: Worker | null;
  private inflight?: string;
  private queued?: { key: string; grid: OpticalGrid };
  private wanted?: string;
  private next?: Prefetch;
  private grid?: OpticalGrid;
  /** Called when a deferred plan is ready to draw. */
  onPlan?: () => void;

  constructor(
    private device: GPUDevice,
    readonly width: number,
    readonly height: number,
    lease?: Lease,
    private readonly spare?: () => GPUBuffer,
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
    this.input = device.createBuffer({
      size: this.stride * height * 16,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.STORAGE,
    });
    this.result = device.createBuffer({ size: this.stride * height * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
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
    // Specialise only the transforms. In particular the direct and film
    // paths should not have to compile three variants of every pipeline.
    const cache = new Map<number, GPUComputePipeline[]>();
    const fixed = stages.map(entryPoint =>
      ['rows', 'rows3', 'finish', 'finish3', 'columns', 'spectra', 'inverseColumns', 'gather'].includes(entryPoint)
        ? undefined : pipeline({ layout, compute: { module, entryPoint } }));
    this.pipelinesFor = (n) => {
      let set = cache.get(n);
      if (!set) {
        set = stages.map((entryPoint, i) => fixed[i] ?? pipeline({
          layout, compute: {
            module, entryPoint,
            constants: entryPoint === 'gather' ? { N: n } : {
              N: n, LANES: entryPoint === 'columns' && (n === 256 || n === 512) ? n / 8 : n / 4,
            },
          },
        }));
        cache.set(n, set);
      }
      return set;
    };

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
    this.worker?.terminate();
    this.worker = null;
    this.plans.clear();
    this.pupils.clear();
    this.pointParams.destroy();
    this.deposits?.destroy();
    this.releaseScene();
    this.input.destroy();
    this.result.destroy();
    for (const buffer of this.buffers) buffer.destroy();
    for (const buffer of this.pool.values()) buffer.destroy();
  }

  // Film borrows input and result but never dispatches the PSF. Drop the
  // transfer, deposits and scratch while retaining compiled pipelines.
  releaseTransfer() {
    if (!this.key && !this.wanted) return;
    this.key = this.family = '';
    this.wanted = this.next = this.queued = undefined;
    this.worker?.terminate();
    if (this.worker) this.worker = undefined;
    this.inflight = undefined;
    this.plans.clear();
    this.planBytes = 0;
    this.points = this.pointGroup = this.rasterGroup = this.raster = undefined;
    this.rasterBindings = undefined;
    this.deposits?.destroy();
    this.deposits = undefined;
    for (const buffer of this.buffers) buffer.destroy();
    for (const buffer of this.pool.values()) buffer.destroy();
    this.pool.clear();
    this.buffers = [];
    this.jobs = [];
  }

  // Both inputs must be integrated flux per grid cell. G4/S must deduct the
  // records from the diffuse population before supplying a non-empty list.
  // An interactive frame may defer a new transfer plan to the worker and
  // keep the previous one, at a scale quantised to 1.1% steps. Readbacks
  // and snapshots always build the exact plan in place.
  prepare(grid: OpticalGrid, points?: PointSourceBuffer, ghost = false, defer = false) {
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
    // Bypass is cheap. Build it in place. A virtual camera's live plan moves
    // with every zoom step like any other, so it is built in the worker too.
    const deferred = defer && !grid.bypass;
    const kernelScale = deferred ? 2 ** (Math.round(Math.log2(scale) * 64) / 64) : scale;
    const parts = [
      kernelScale,
      ghost,
      grid.bypass, grid.monochromatic,
      camera.presetId, grid.survey.id,
      camera.aureoleCorePx,
      camera.aureoleEnergyFrac,
      camera.apertureDiameterM,
      camera.spiderVanes, camera.pixelResponse, camera.pulseFuv, camera.pulseNuv,
      camera.apertureShape,
      camera.centralObstructionRatio,
      camera.outerPupilRatio, camera.mirrorPadCount,
      camera.stpsf, camera.wavefrontRmsNm, camera.wfiSca, camera.wfiFilterUm, camera.wfiGrism, camera.nircamModule,
      camera.filterFracBandwidth,
      camera.seeingFwhmArcsec,
      wavelengths,
      grid.supplements?.map(({ wavelengths, narrow }) => [wavelengths, narrow]),
      // Live frames may trim the far wing and coarsen a smooth PSF. Keep
      // the exact plan of a still meanwhile, as for any change of scale.
      deferred,
    ];
    const key = JSON.stringify(parts);
    if (key === this.key) {
      // A zoom reversal may return to the active scale before the reply.
      this.wanted = undefined;
      this.queued = undefined;
      return this.preparePoints(points);
    }
    const at = 0;
    const family = JSON.stringify(parts.slice(1, -1));
    const kernelGrid = { ...grid, pixelScaleArcsec: kernelScale };
    let plan = this.plans.get(key);
    if (plan) {
      this.plans.delete(key);
      this.plans.set(key, plan);
    } else {
      // Only a change of scale keeps the old plan meanwhile. A new
      // instrument, survey or mode is never drawn with the previous one.
      // Keep the previous plan only within a quarter octave of its scale.
      // A jump, such as a new framing, is drawn with the right PSF at once.
      if (deferred && this.key && family === this.family &&
          Math.abs(Math.log2(kernelScale / this.kernelScale)) <= .25) {
        const step = Math.sign(kernelScale - this.kernelScale);
        if (this.request(key, kernelGrid, { parts, at, step })) return this.preparePoints(points);
      }
      plan = buildTransferPlan(kernelGrid, width, height, device.limits, this.pupils, deferred);
      this.store(key, plan);
    }
    this.wanted = undefined;
    this.key = '';
    for (const buffer of this.buffers) buffer.destroy();
    this.buffers = [];
    this.jobs = [];

    const create = (size: number, usage = GPUBufferUsage.STORAGE) => {
      if (size > device.limits.maxBufferSize ||
          ((usage & GPUBufferUsage.STORAGE) && size > device.limits.maxStorageBufferBindingSize)) {
        throw new RangeError('Telescope buffer exceeds the graphics budget');
      }
      return device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST });
    };
    const allocate = (size: number, usage = GPUBufferUsage.STORAGE) => {
      const buffer = create(size, usage);
      this.buffers.push(buffer);
      return buffer;
    };
    const upload = (data: Float32Array<ArrayBuffer>) => {
      const buffer = allocate(data.byteLength);
      device.queue.writeBuffer(buffer, 0, data);
      return buffer;
    };
    const kept = new Map<string, GPUBuffer>();
    const work = (role: string, size: number, fill?: () => Float32Array<ArrayBuffer>) => {
      const key = role + ':' + size;
      let buffer = this.pool.get(key);
      if (!buffer) {
        buffer = create(size);
        if (fill) device.queue.writeBuffer(buffer, 0, fill());
      }
      kept.set(key, buffer);
      return buffer;
    };
    this.layers = grid.supplements?.length ?? 0;
    const dummy = work('dummy', POINT_SOURCE_BYTES);
    const isolated = work('isolated', this.layers ? width * height * 16 : 16);
    const { r, n, wide, step, decimate } = plan;
    this.pipelines = this.pipelinesFor(n);
    // A smooth PSF is convolved on cells of `decimate` pixels, then
    // interpolated back. The transforms see only the coarse grid.
    const gw = Math.ceil(width / decimate), gh = Math.ceil(height / decimate);
    const gstride = decimate > 1 ? Math.ceil(gw / 16) * 16 : this.stride;
    // A single decimated layer needs no full-size output until upsample.
    // Its reduced source is dead by then.
    // The raster has drained the tile pool. A single layer can borrow
    // the spill fallback until upsampling, before another raster starts.
    const spare = !this.layers && decimate > 1 ? this.spare?.() : undefined;
    const coarseBytes = gstride * gh * 16;
    const planes: Planes = decimate > 1
      ? [this.layers ? work('coarse scene', gstride * gh * 16) : this.result,
         spare && spare.size >= coarseBytes ? spare : work('coarse result', coarseBytes)]
      : [this.input, this.result];
    const tiles = Math.ceil(gw / step);
    const outputs = tiles * Math.ceil(gh / step);
    // A source tile starts a quarter-transform before its output. Include
    // negative origins and the trailing partial tile when their halos overlap.
    const sourceTiles = wide ? 1 + Math.ceil((gw + n / 4) / step) : tiles;
    const sources = wide ? sourceTiles * (1 + Math.ceil((gh + n / 4) / step)) : outputs;
    const bytes = (n / 2 + 1) * n * 8;
    const channels = wide ? 1 : 3;
    // At most 24 wide tiles fit in 100 MiB. Gather addresses a source
    // tile in eight bits.
    // On phones keep at most 512² complex samples per channel
    // (plus the Nyquist column), or one full tile for larger transforms.
    // Extra batches only split the independent output tile list.
    const mobileTiles = Math.max(1, Math.floor(2 * 512 * 512 / (n * n)));
    const capacity = Math.min(
      sources,
      // A reduced image needs only one RGB tile of scratch. Keep the
      // full batch on desktop grids to amortise dispatch boundaries.
      wide ? 24 : decimate > 1 ? 1 : this.spare ? mobileTiles : sources,
      Math.floor(Math.min(device.limits.maxStorageBufferBindingSize ?? Infinity, (wide ? 100 : 32) * 1024 * 1024) / (channels * bytes)),
    );
    const scratch = work('scratch', r ? capacity * channels * bytes : 16);
    const acc = wide ? work('accumulator', Math.min(capacity, outputs) * bytes) : isolated;
    const roots = work('roots', n * 4, () =>
      Float32Array.from({ length: n }, (_, i) => {
        const angle = (-2 * Math.PI * Math.floor(i / 2)) / n;
        return i % 2 ? Math.sin(angle) : Math.cos(angle);
      }),
    );
    const params: number[][] = [];
    const jobs: { layer: number; resources: GPUBuffer[]; index: number; calls: Call[]; planes?: Planes }[] = [];
    const resident = new Map<number, { sums: GPUBuffer; blocks: Block[]; groups: Group[] }>();
    const firstBand = [true, true, true];
    for (let layer = 0; layer <= this.layers; layer++) {
      const header = [width, height, 0, 0, 0, 0, n, 0, r, 0, 0, this.stride, layer, this.layers];
      if (plan.pinhole[layer]!.length)
        header.push(...new Int32Array(Float32Array.from(plan.pinhole[layer]!).buffer));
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
      if (decimate > 1) {
        // Sum each cell's flux once per layer, after separation and points.
        jobs.push({ layer, resources: [dummy, dummy, isolated], index: params.length, planes: [this.input, planes[0]],
          calls: [['decimate', Math.ceil(gw / 8), Math.ceil(gh / 8), 1]] });
        params.push([width, height, 0, 0, gw, gh, 0, 0, 0, 0, 0, this.stride, layer, this.layers, decimate, gstride]);
      }
      for (let band = 0; band < 3; band += channels) {
        const slot = plan.slots[layer]![band / channels]!;
        // A missing mix term has an all-zero LUT and supplements never
        // receive sky or in-scattering. Initialise on the first live layer.
        if (slot < 0) continue;
        let entry = resident.get(slot);
        if (!entry) {
          const data = plan.entries[slot]!;
          const groups = data.groups.map(({ first, count, packed }) => ({ first, count, transfer: upload(packed) }));
          entry = {
            sums: upload(data.sums),
            groups,
            blocks: data.blocks.map(({ dx, dy, group }) => ({ dx, dy, transfer: groups[group]!.transfer })),
          };
          resident.set(slot, entry);
        }
        const { blocks, sums } = entry;
        for (let out = 0; out < outputs; out += capacity) {
          const batch = Math.min(capacity, outputs - out);
          for (
            let start = wide ? 0 : out;
            start < (wide ? sources : out + batch);
            start += capacity
          ) {
            const count = Math.min(capacity, sources - start);
            const push = (
              transfer: GPUBuffer,
              calls: Call[],
              initialise = false,
              terms = sums,
            ) => {
              jobs.push({
                layer,
                resources: [transfer, terms, acc],
                index: params.length,
                calls,
                planes,
              });
              params.push([
                gw,
                gh,
                start,
                out,
                Number(!wide && decimate > 1 && gw*gh < (2*r+2)**2),
                0,
                n,
                band,
                plan.wing?.fullRadius ?? r,
                Number(firstBand[band]),
                0,
                gstride,
                layer,
                this.layers,
                step,
                tiles,
                sourceTiles,
                count,
                wide ? step + n / 4 : r,
                batch,
                Number(initialise),
              ]);
            };
            const forward: Call = ['rows', n, count, channels];
            const finish: Call = ['finish', step, batch, channels];
            if (!wide) {
              // One group per row transforms all three bands (rows3, finish3).
              push(blocks[0]!.transfer, [['rows3', n, count, 1], ['columns', n / 2 + 1, count, channels],
                ['finish3', step, batch, 1]]);
              continue;
            }
            push(blocks[0]!.transfer, [forward, ['spectra', n / 2 + 1, count, 1]]);
            // Cull empty shifts on the CPU once, instead of testing them
            // independently at every frequency in every frame. Each group
            // sums its terms in block order, as successive accumulates did.
            for (const [g, group] of entry.groups.entries()) {
              const terms: number[][] = [];
              for (let dst = 0; dst < batch; dst++) {
                const tile = out + dst;
                terms.push([]);
                for (let i = group.first; i < group.first + group.count; i++) {
                  const x = (tile % tiles) + 1 - blocks[i]!.dx;
                  const y = Math.floor(tile / tiles) + 1 - blocks[i]!.dy;
                  const src = y * sourceTiles + x - start;
                  if (x >= 0 && x < sourceTiles && src >= 0 && src < count)
                    terms[dst]!.push((i - group.first) * 256 + src);
                }
              }
              const initialise = start === 0 && g === 0;
              if (!initialise && terms.every((t) => !t.length)) continue;
              const table = [];
              let next = 2 * batch;
              for (const t of terms) { table.push(next, t.length); next += t.length; }
              const list = upload(Float32Array.from([...table, ...terms.flat()]));
              push(group.transfer, [['gather', Math.ceil(bytes / (8 * 128)), batch, 1]], initialise, list);
            }
            if (start + count === sources)
              push(blocks[0]!.transfer, [['inverseColumns', n / 2 + 1, batch, 1], finish]);
          }
        }
        firstBand[band] = false;
      }
    }
    if (plan.wing) {
      // The full-resolution result is already in place. Use the same
      // overlap-save dispatches on cell sums and add the reconstructed wing.
      const { decimate: d, radius, fullRadius, transfer } = plan.wing;
      const w = Math.ceil(width/d), h = Math.ceil(height/d), stride = Math.ceil(w/16)*16;
      const coarse: Planes = [work('coarse scene', stride*h*16), work('coarse result', stride*h*16)];
      const mass = resident.get(plan.slots[0]![0]!)!.sums;
      jobs.push({ layer: 0, resources: [dummy, mass, isolated], index: params.length, planes: [this.input, coarse[0]],
        calls: [['decimate', Math.ceil(w/8), Math.ceil(h/8), 1]] });
      params.push([width,height,0,0,w,h,0,0,fullRadius,0,0,this.stride,0,0,d,stride]);
      const spectrum = upload(transfer);
      const span = n-2*radius, across = Math.ceil(w/span), total = across*Math.ceil(h/span);
      for (let start=0; start<total; start+=capacity) {
        const count = Math.min(capacity,total-start);
        jobs.push({ layer: 0, resources: [spectrum, dummy, isolated], index: params.length, planes: coarse,
          calls: [['rows3',n,count,1],['columns',n/2+1,count,3],['finish3',span,count,1]] });
        // A radius of zero skips edge division on already normalised cells.
        params.push([w,h,start,start,0,0,n,0,0,1,0,stride,0,0,span,across,across,count,radius,count,0]);
      }
      jobs.push({ layer: 0, resources: [dummy, coarse[1], isolated], index: params.length,
        calls: [['upsample',Math.ceil(width/8),Math.ceil(height/8),1]] });
      params.push([width,height,0,0,w,h,0,0,0,1,0,this.stride,0,0,d,w]);
    }
    if (decimate > 1 && r) {
      // Interpolate the coarse result once all layers have accumulated in it.
      jobs.push({ layer: this.layers, resources: [dummy, planes[1], isolated], index: params.length,
        calls: [['upsample', Math.ceil(width / 8), Math.ceil(height / 8), 1]] });
      params.push([width, height, 0, 0, gw, gh, 0, 0, 0, 0, 0, this.stride, 0, 0, decimate, gw]);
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
    // Gather jobs share a transfer but each has its own term list.
    const groups = new Map<string, GPUBindGroup>();
    const ids = new Map<GPUBuffer, number>();
    const id = (b: GPUBuffer) => ids.get(b) ?? (ids.set(b, ids.size), ids.size - 1);
    for (const {
      layer,
      resources: [transfer, sums, target],
      index,
      calls,
      planes: [scene, result] = [this.input, this.result],
    } of jobs) {
      const buffers = [uniforms, scene, result, scratch, transfer!, sums!, roots, dummy, target!];
      const key = buffers.map(id).join();
      let group = groups.get(key);
      if (!group) groups.set(key, group = this.bind(buffers));
      this.jobs.push({ layer, group, offset: index * stride, calls });
    }
    for (const [key, buffer] of this.pool) if (!kept.has(key)) buffer.destroy();
    this.pool = kept;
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
    this.family = family;
    this.kernelScale = kernelScale;
  }

  /** A deferred plan is still being built. The session redraws on arrival. */
  get pending() {
    return this.wanted !== undefined && this.wanted !== this.key;
  }

  private store(key: string, plan: TransferPlan) {
    const old = this.plans.get(key);
    if (old) this.planBytes -= old.bytes;
    this.plans.delete(key);
    this.plans.set(key, plan);
    this.planBytes += plan.bytes;
    // Keep recent scales for zooming back. Never evict the newest plan.
    for (const [k, p] of this.plans) {
      if (this.planBytes <= PLAN_CACHE_BYTES || this.plans.size <= 1) break;
      this.plans.delete(k);
      this.planBytes -= p.bytes;
    }
  }

  private request(key: string, grid: OpticalGrid, next: Prefetch): boolean {
    if (this.worker === null || typeof Worker === 'undefined') return false;
    if (!this.worker) {
      try {
        this.worker = new Worker(new URL('./telescope-worker.ts', import.meta.url), { type: 'module' });
      } catch {
        this.worker = null;
        return false;
      }
      this.worker.onmessage = ({ data }: MessageEvent<{ key: string; plan: TransferPlan }>) => {
        this.inflight = undefined;
        this.store(data.key, data.plan);
        const queued = this.queued;
        this.queued = undefined;
        if (queued && !this.plans.has(queued.key)) this.post(queued.key, queued.grid);
        else this.prefetch();
        if (data.key === this.wanted) this.onPlan?.();
      };
      this.worker.onerror = this.worker.onmessageerror = (event: Event) => {
        event.preventDefault?.();
        // Live plans then build on the main thread for the rest of the session.
        console.warn('[Rosse GPU]', `Telescope plan worker failed: ${(event as ErrorEvent).message ?? event.type}; building plans on the main thread`);
        this.worker?.terminate();
        this.worker = null;
        this.inflight = this.queued = undefined;
        // Draw again so the next frame builds the plan in place.
        this.onPlan?.();
      };
    }
    this.wanted = key;
    this.next = next;
    this.grid = grid;
    if (this.inflight === key) return true;
    if (this.inflight) {
      this.queued = { key, grid };
      return true;
    }
    return this.post(key, grid);
  }

  private post(key: string, grid: OpticalGrid) {
    const { maxStorageBufferBindingSize, maxBufferSize } = this.device.limits;
    try {
      this.worker!.postMessage({ key, grid, width: this.width, height: this.height,
        limits: { maxStorageBufferBindingSize, maxBufferSize }, approximate: true });
    } catch {
      return false;
    }
    this.inflight = key;
    return true;
  }

  // Zooming continues in the same direction. Build the next step ahead.
  private prefetch() {
    const next = this.next;
    if (!next?.step || this.inflight || !this.wanted || !this.plans.has(this.wanted)) return;
    const scale = next.parts[next.at] as number;
    const ahead = 2 ** (Math.round(Math.log2(scale) * 64 + next.step) / 64);
    const parts = next.parts.map((part, i) => i === next.at ? ahead : part);
    const key = JSON.stringify(parts);
    if (this.plans.has(key) || !this.grid) return;
    this.post(key, { ...this.grid, pixelScaleArcsec: ahead });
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
    // The scene was written straight into the input plane.
    direct = false,
  ) {
    if (raster) {
      if (this.raster !== raster) {
        const buffers = this.rasterBindings!.slice();
        buffers[4] = raster;
        this.rasterGroup = this.bind(buffers);
        this.raster = raster;
      }
    } else if (!direct)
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

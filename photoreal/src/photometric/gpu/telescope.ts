import type { Lease } from './context';
import { ghostPupil } from '../observe/artefacts';
import shader from '../../shaders/photometric/telescope.wgsl?raw';
import pyramidShader from '../../shaders/photometric/telescope-pyramid.wgsl?raw';
import brightShader from '../../shaders/photometric/telescope-bright.wgsl?raw';
import splatTypes from '../../shaders/photometric/splat-types.wgsl?raw';
import abiWgsl from '../../shaders/photometric/generated/abi.wgsl?raw';
import constantsWgsl from '../../shaders/photometric/generated/constants.wgsl?raw';
import records from '../../shaders/photometric/scene-buffers.wgsl?raw';
import { resolveWgslModule } from './wgsl-modules';
import { computeCameraPixelScaleArcsec } from '../camera-optics';
import type { OpticalGrid } from '../observe/psf';
import { buildTransferPlan, type PyramidMode, type TransferPlan } from './telescope-plan';
import type { PyramidTransfer } from './telescope-pyramid';
import { deviceMemoryBudget } from './memory-budget';
import { POINT_SOURCE_BYTES, type PointSourceBuffer } from './scene-buffers';

const stages = [
  'pinhole',
  'columns',
  'separate',
  'isolateRaster',
  'splitReflection',
  'reflectPupil',
  'decimate',
  'upsample',
  'rows3',
  'finish3',
  'restrict2x',
  'conv64Rgb',
  'brightGather',
] as const;
type Call = [(typeof stages)[number], number, number, number];
type Block = { dx: number; dy: number; transfer: GPUBuffer };
type Group = { first: number; count: number; transfer: GPUBuffer };
type Job = { layer: number; group: GPUBindGroup; offset: number; calls: Call[]; pipeSet?: GPUComputePipeline[] };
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
  private readonly pyramidLayout: GPUBindGroupLayout;
  private readonly pyramidRestrict: GPUComputePipeline;
  private readonly pyramidConv64: GPUComputePipeline;
  private readonly pyramidBrightGather: GPUComputePipeline;
  private readonly brightDepositLayout: GPUBindGroupLayout;
  private readonly brightExtractLayout: GPUBindGroupLayout;
  private readonly brightDepositPipe: GPUComputePipeline;
  private readonly brightExtractPipe: GPUComputePipeline;
  private readonly brightExtractParams: GPUBuffer;
  private readonly brightDepositParams: GPUBuffer;
  private readonly fallbackAutoExp: GPUBuffer;
  private pyrSumsExactBuf?: GPUBuffer;
  private pyrEnvKBuf?: GPUBuffer;
  private brightDepositGroup?: GPUBindGroup;
  private brightExtracted = false;
  private manualBrightStars = false;
  readonly brightBuf: GPUBuffer;
  readonly maxBright = 16384;
  /** Optional cap override for Stage C forced-overflow testing (defaults to maxBright). */
  brightMaxOverride?: number;
  /** Minimum flux / whiteSpan threshold for routing an unresolved star into exact brightGather. */
  brightThresh = 0.5;
  /** Fallback white span (nMgy) when auto_exp_state has not metered levels yet. */
  brightFallbackWhite = 1.0;
  /** Optional renderer auto_exp_state buffer used for display-level threshold scaling. */
  autoExpStateBuf?: GPUBuffer;
  /** Active pyramid transfer metadata (sumsExact, envK, rEe998, hfRadius) when pyramid is active. */
  activePyramid?: PyramidTransfer;
  /** Number of supplementary filter layers active on the prepared plan (0 for single-layer frames). */
  get layerCount() {
    return this.layers;
  }
  /** Tier policy: 'pyramid-wide' (default: pyramid replaces wide FFT, narrow stays on 3-band FFT) or 'pyramid' (all FFT kernels). */
  transform: 'pyramid-wide' | 'pyramid' = 'pyramid-wide';
  /** Enable bright-star exact-kernel gather on native pyramid level. */
  pyramidBrightEnable = true;
  private get pyramidMode(): PyramidMode {
    return this.transform === 'pyramid' ? 'all' : 'wide';
  }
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
      ['rows3', 'finish3', 'columns', 'restrict2x', 'conv64Rgb', 'brightGather'].includes(entryPoint)
        ? undefined : pipeline({ layout, compute: { module, entryPoint } }));
    const pyramidModule = device.createShaderModule({ code: pyramidShader });
    this.pyramidLayout = device.createBindGroupLayout({
      entries: Array.from({ length: 8 }, (_, binding) => ({
        binding,
        visibility: GPUShaderStage.COMPUTE,
        buffer: {
          type: binding === 0 ? 'uniform' : binding === 2 ? 'storage' : 'read-only-storage',
          hasDynamicOffset: binding === 0,
        },
      })),
    });
    const pyrLayout = device.createPipelineLayout({ bindGroupLayouts: [this.pyramidLayout] });
    this.pyramidRestrict = pipeline({ layout: pyrLayout, compute: { module: pyramidModule, entryPoint: 'restrict2x' } });
    this.pyramidConv64 = pipeline({ layout: pyrLayout, compute: { module: pyramidModule, entryPoint: 'conv64Rgb' } });
    this.pyramidBrightGather = pipeline({ layout: pyrLayout, compute: { module: pyramidModule, entryPoint: 'brightGather' } });
    this.brightBuf = device.createBuffer({
      size: 16 + this.maxBright * 32,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    this.brightExtractParams = device.createBuffer({
      size: 48,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.brightDepositParams = device.createBuffer({
      size: 48,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.fallbackAutoExp = device.createBuffer({
      size: 32,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    const brightModule = device.createShaderModule({
      code: resolveWgslModule('telescope-bright.wgsl', {
        'telescope-bright.wgsl': brightShader,
        'splat-types.wgsl': splatTypes,
        'generated/abi.wgsl': abiWgsl,
        'generated/constants.wgsl': constantsWgsl,
        'scene-buffers.wgsl': records,
      }),
    });
    this.brightDepositLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 5, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 6, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      ],
    });
    this.brightDepositPipe = pipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [this.brightDepositLayout] }),
      compute: { module: brightModule, entryPoint: 'depositPyramid' },
    });
    this.brightExtractLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 7, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 8, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 9, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 10, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'unfilterable-float' } },
        { binding: 11, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'unfilterable-float' } },
        { binding: 12, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'unfilterable-float' } },
      ],
    });
    this.brightExtractPipe = pipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [this.brightExtractLayout] }),
      compute: { module: brightModule, entryPoint: 'extractBrightStars' },
    });
    this.pipelinesFor = (n) => {
      let set = cache.get(n);
      if (!set) {
        set = stages.map((entryPoint, i) => {
          if (entryPoint === 'restrict2x') return this.pyramidRestrict;
          if (entryPoint === 'conv64Rgb') return this.pyramidConv64;
          if (entryPoint === 'brightGather') return this.pyramidBrightGather;
          return fixed[i] ?? pipeline({
            layout, compute: {
              module, entryPoint,
              constants: {
                N: n, LANES: entryPoint === 'columns' && (n === 256 || n === 512) ? n / 8 : n / 4,
              },
            },
          });
        });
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
    this.brightBuf.destroy();
    this.brightExtractParams.destroy();
    this.brightDepositParams.destroy();
    this.fallbackAutoExp.destroy();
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
      this.transform,
      this.pyramidBrightEnable,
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
      plan = buildTransferPlan(kernelGrid, width, height, device.limits, this.pupils, deferred, this.pyramidMode);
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
    const { r, n, step, decimate } = plan;
    this.activePyramid = undefined;
    this.pyrSumsExactBuf = undefined;
    this.pyrEnvKBuf = undefined;
    this.brightDepositGroup = undefined;
    if (plan.pyramid) {
      this.activePyramid = plan.pyramid;
      const pyrLayers = plan.pyramidLayers ?? [plan.pyramid];
      const uSep = this.buildPyramid(
        pyrLayers,
        allocate,
        work,
        upload,
        dummy,
        isolated,
        ghost ? { camera, wavelengths } : undefined,
      );
      for (const [k, buffer] of this.pool) if (!kept.has(k)) buffer.destroy();
      this.pool = kept;
      this.rasterBindings = uSep
        ? [uSep, this.input, this.result, dummy, dummy, dummy, dummy, dummy, isolated]
        : undefined;
      this.raster = undefined;
      this.rasterGroup = undefined;
      this.preparePoints(points);
      this.key = key;
      this.family = family;
      this.kernelScale = kernelScale;
      return;
    }
    this.pipelines = this.pipelinesFor(n);
    // A smooth PSF is convolved on cells of `decimate` pixels, then
    // interpolated back. The transforms see only the coarse grid.
    const gw = Math.ceil(width / decimate), gh = Math.ceil(height / decimate);
    const gstride = decimate > 1 ? Math.ceil(gw / 16) * 16 : this.stride;
    const spare = !this.layers && decimate > 1 ? this.spare?.() : undefined;
    const coarseBytes = gstride * gh * 16;
    const planes: Planes = decimate > 1
      ? [this.layers ? work('coarse scene', gstride * gh * 16) : this.result,
         spare && spare.size >= coarseBytes ? spare : work('coarse result', coarseBytes)]
      : [this.input, this.result];
    const tiles = Math.ceil(gw / step);
    const outputs = tiles * Math.ceil(gh / step);
    const bytes = (n / 2 + 1) * n * 8;
    const channels = 3;
    const mobileTiles = Math.max(1, Math.floor(2 * 512 * 512 / (n * n)));
    const capacity = Math.min(
      outputs,
      decimate > 1 ? 1 : this.spare ? mobileTiles : outputs,
      Math.floor(Math.min(device.limits.maxStorageBufferBindingSize ?? Infinity, 32 * 1024 * 1024) / (channels * bytes)),
    );
    const scratch = work('scratch', r ? capacity * channels * bytes : 16);
    const roots = work('roots', n * 4, () =>
      Float32Array.from({ length: n }, (_, i) => {
        const angle = (-2 * Math.PI * Math.floor(i / 2)) / n;
        return i % 2 ? Math.sin(angle) : Math.cos(angle);
      }),
    );
    const params: number[][] = [];
    const jobs: { layer: number; resources: GPUBuffer[]; index: number; calls: Call[]; planes?: Planes }[] = [];
    const resident = new Map<number, { sums: GPUBuffer; blocks: Block[]; groups: Group[] }>();
    let firstLayer = true;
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
        jobs.push({ layer, resources: [dummy, dummy, isolated], index: params.length, planes: [this.input, planes[0]],
          calls: [['decimate', Math.ceil(gw / 8), Math.ceil(gh / 8), 1]] });
        params.push([width, height, 0, 0, gw, gh, 0, 0, 0, 0, 0, this.stride, layer, this.layers, decimate, gstride]);
      }
      const slot = plan.slots[layer]![0]!;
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
        jobs.push({
          layer,
          resources: [blocks[0]!.transfer, sums, isolated],
          index: params.length,
          calls: [['rows3', n, batch, 1], ['columns', n / 2 + 1, batch, 3], ['finish3', step, batch, 1]],
          planes,
        });
        params.push([
          gw,
          gh,
          out,
          out,
          Number(decimate > 1 && gw * gh < (2 * r + 2) ** 2),
          0,
          n,
          0,
          plan.wing?.fullRadius ?? r,
          Number(firstLayer),
          0,
          gstride,
          layer,
          this.layers,
          step,
          tiles,
          tiles,
          batch,
          r,
          batch,
          0,
        ]);
      }
      firstLayer = false;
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
        limits: { maxStorageBufferBindingSize, maxBufferSize }, approximate: true, pyramidMode: this.pyramidMode });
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
      this.brightDepositGroup = undefined;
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
    if (records && this.deposits && this.activePyramid && this.pyrSumsExactBuf && this.pyrEnvKBuf) {
      this.brightDepositGroup = this.device.createBindGroup({
        layout: this.brightDepositLayout,
        entries: [
          { binding: 0, resource: { buffer: this.brightDepositParams } },
          { binding: 1, resource: { buffer: this.brightBuf } },
          { binding: 2, resource: { buffer: this.pyrSumsExactBuf } },
          { binding: 3, resource: { buffer: this.pyrEnvKBuf } },
          { binding: 4, resource: { buffer: this.autoExpStateBuf ?? this.fallbackAutoExp } },
          { binding: 5, resource: { buffer: records } },
          { binding: 6, resource: { buffer: this.deposits } },
        ],
      });
    } else {
      this.brightDepositGroup = undefined;
    }
  }

  private writeBrightParams(buf: GPUBuffer, count: number, fluxCfgX: number, useAutoExp: boolean) {
    const pyr = this.activePyramid!;
    const maxB = this.brightMaxOverride !== undefined
      ? Math.min(Math.max(0, this.brightMaxOverride), this.maxBright)
      : this.maxBright;
    const raw = new ArrayBuffer(48);
    const u = new Uint32Array(raw);
    const f = new Float32Array(raw);
    u[0] = this.width;
    u[1] = this.height;
    u[2] = count;
    u[3] = maxB;
    u[4] = pyr.sumsRadius;
    u[5] = pyr.sumsStride;
    u[6] = pyr.hfRadius;
    u[7] = pyr.rEe998;
    f[8] = this.brightThresh;
    f[9] = this.brightFallbackWhite;
    f[10] = fluxCfgX;
    u[11] = useAutoExp ? 1 : 0;
    this.device.queue.writeBuffer(buf, 0, raw);
    this.device.queue.writeBuffer(this.brightBuf, 4, new Uint32Array([maxB]));
  }

  private depositPoints(pass: GPUComputePassEncoder) {
    if (!this.pointGroup) return;
    if (this.activePyramid && this.pyramidBrightEnable && this.brightDepositGroup) {
      this.writeBrightParams(this.brightDepositParams, this.count, 1.0, !!this.autoExpStateBuf);
      pass.setBindGroup(0, this.brightDepositGroup);
      pass.setPipeline(this.brightDepositPipe);
      pass.dispatchWorkgroups(Math.ceil(this.count / 64));
      pass.setBindGroup(0, this.pointGroup);
      pass.setPipeline(this.mergeDeposits);
      pass.dispatchWorkgroups(Math.ceil(this.width / 8), Math.ceil(this.height / 8));
      return;
    }
    pass.setBindGroup(0, this.pointGroup);
    pass.setPipeline(this.deposit);
    pass.dispatchWorkgroups(Math.ceil(this.count / 64));
    pass.setPipeline(this.mergeDeposits);
    pass.dispatchWorkgroups(Math.ceil(this.width / 8), Math.ceil(this.height / 8));
  }

  /**
   * Stage C: Extract bright unresolved stars directly from renderer `proj_prims` (after
   * `dustVolumePass`, before `rasterTilesPass`). Overflow stars remain untouched in `proj_prims`
   * so `tile-radiative-raster` deposits them into the pyramid with 100% flux conservation.
   */
  encodeExtractBrightStars(
    enc: GPUCommandEncoder,
    args: {
      obsBuf: GPUBuffer;
      projPrimsBuf: GPUBuffer;
      tileBoundsBuf: GPUBuffer;
      autoExpStateBuf: GPUBuffer;
      dvViews: [GPUTextureView, GPUTextureView, GPUTextureView];
      activeSlots: number;
    },
  ) {
    if (!this.activePyramid || !this.pyramidBrightEnable || !this.pyrSumsExactBuf || !this.pyrEnvKBuf) return;
    this.autoExpStateBuf = args.autoExpStateBuf;
    enc.clearBuffer(this.brightBuf, 0, 4);
    this.manualBrightStars = false;
    this.brightExtracted = true;
    if (args.activeSlots <= 0) return;
    this.writeBrightParams(this.brightExtractParams, args.activeSlots, 1.0, true);
    const bg = this.device.createBindGroup({
      layout: this.brightExtractLayout,
      entries: [
        { binding: 0, resource: { buffer: this.brightExtractParams } },
        { binding: 1, resource: { buffer: this.brightBuf } },
        { binding: 2, resource: { buffer: this.pyrSumsExactBuf } },
        { binding: 3, resource: { buffer: this.pyrEnvKBuf } },
        { binding: 4, resource: { buffer: args.autoExpStateBuf } },
        { binding: 7, resource: { buffer: args.obsBuf } },
        { binding: 8, resource: { buffer: args.projPrimsBuf } },
        { binding: 9, resource: { buffer: args.tileBoundsBuf } },
        { binding: 10, resource: args.dvViews[0] },
        { binding: 11, resource: args.dvViews[1] },
        { binding: 12, resource: args.dvViews[2] },
      ],
    });
    const pass = enc.beginComputePass({ label: 'Telescope bright-star extract' });
    pass.setPipeline(this.brightExtractPipe);
    pass.setBindGroup(0, bg);
    pass.dispatchWorkgroups(Math.ceil(args.activeSlots / 64));
    pass.end();
  }

  /** Populate the bright-star buffer directly (each star: 8 words = [fx,fy,rAct,0, rx,ry,rz,0]). */
  setPyramidBrightStars(stars: ArrayBufferView | null, count: number) {
    const n = Math.min(Math.max(0, count), this.maxBright);
    this.manualBrightStars = n > 0;
    this.device.queue.writeBuffer(this.brightBuf, 0, new Uint32Array([n, 0, 0, 0]));
    if (stars && n > 0) {
      this.device.queue.writeBuffer(this.brightBuf, 16, stars.buffer as ArrayBuffer, stars.byteOffset, n * 32);
    }
  }

  private buildPyramid(
    pyrLayers: PyramidTransfer[],
    allocate: (size: number, usage?: GPUBufferUsageFlags) => GPUBuffer,
    work: (role: string, size: number, fill?: () => Float32Array<ArrayBuffer>) => GPUBuffer,
    upload: (data: Float32Array<ArrayBuffer>) => GPUBuffer,
    dummy: GPUBuffer,
    isolated: GPUBuffer,
    ghost?: { camera: OpticalGrid['camera']; wavelengths: readonly number[] },
  ): GPUBuffer | undefined {
    const { device, width, height } = this;
    const alignment = device.limits.minUniformBufferOffsetAlignment;
    const uStride = Math.ceil(80 / alignment) * alignment;
    const sepStride = Math.ceil(192 / alignment) * alignment;
    this.pipelines = this.pipelinesFor(256);

    let uSep: GPUBuffer | undefined;
    if (this.layers > 0) {
      const sepData = new Int32Array(((this.layers + 1) * sepStride) / 4);
      for (let layer = 0; layer <= this.layers; layer++) {
        sepData.set([width, height, 0, 0, 0, 0, 64, 0, 0, 0, 0, this.stride, layer, this.layers], (layer * sepStride) / 4);
      }
      uSep = allocate(sepData.byteLength, GPUBufferUsage.UNIFORM);
      device.queue.writeBuffer(uSep, 0, sepData);
    }

    const dummyAcc = work('pyr_dummy_acc', 16);

    for (let layer = 0; layer <= this.layers; layer++) {
      const pyr = pyrLayers[layer]!;
      const isPrimary = layer === this.layers;
      if (uSep) {
        const sepGroup = this.bind([uSep, this.input, this.result, dummy, dummy, dummy, dummy, dummy, isolated]);
        this.jobs.push({
          layer,
          group: sepGroup,
          offset: layer * sepStride,
          calls: [['separate', Math.ceil(width / 8), Math.ceil(height / 8), 1]],
        });
      }

      const { levels, rcCoarsest, useStockhamCoarsest, coreRadii, hfRadius, sumsRadius, sumsStride, interiorMassAA } = pyr;
      const otfBufs = pyr.otfs64.map((a) => upload(a));
      const sumsBuf = upload(pyr.sumsAA);
      const exactKBuf = upload(pyr.exactKernel);
      if (isPrimary) {
        this.pyrSumsExactBuf = upload(pyr.sumsExact);
        this.pyrEnvKBuf = upload(pyr.envK);
      }
      const sumsFlag = sumsStride > 1 ? 32 : 0;

      // Allocate padded coarse planes for levels 1..levels-1 (1/2x, 1/4x, 1/8x, optional 1/16x).
      const dims: { w: number; h: number; s: number; pad: number; cIn: GPUBuffer; cOut: GPUBuffer }[] = [
        { w: width, h: height, s: this.stride, pad: 0, cIn: this.input, cOut: this.result },
      ];
      for (let lvl = 1; lvl < levels; lvl++) {
        const div = 1 << lvl;
        const isCoarsestStockham = lvl === levels - 1 && useStockhamCoarsest;
        const pad = isCoarsestStockham ? 11 : 6;
        const rawW = Math.ceil(width / div) + 2 * pad;
        const w = isCoarsestStockham ? Math.ceil(rawW / 16) * 16 : rawW;
        const h = Math.ceil(height / div) + 2 * pad;
        const s = Math.ceil(w / 16) * 16;
        dims.push({
          w,
          h,
          s,
          pad,
          cIn: work(`pyr_c${div}_in`, s * h * 16),
          cOut: work(`pyr_c${div}_out`, s * h * 16),
        });
      }

      type PyrCfg = {
        srcW: number; srcH: number; dstW: number; dstH: number;
        srcStride: number; dstStride: number; padCells: number; coarsePadCells: number;
        fullRadius: number; coreRadius: number; flags: number; hfRadius: number;
        coarseW: number; coarseH: number; coarseStride: number;
      };
      const pyrCfgs: PyrCfg[] = [];
      const pyrDispatches: {
        stage: 'restrict2x' | 'conv64Rgb' | 'brightGather';
        x: number; y: number;
        src: GPUBuffer; dst: GPUBuffer; otf: GPUBuffer; coarse: GPUBuffer;
        cfgIndex: number;
      }[] = [];

      const addPyr = (
        stage: 'restrict2x' | 'conv64Rgb' | 'brightGather',
        x: number, y: number,
        src: GPUBuffer, dst: GPUBuffer, otf: GPUBuffer, coarse: GPUBuffer,
        c: PyrCfg,
      ) => {
        pyrDispatches.push({ stage, x, y, src, dst, otf, coarse, cfgIndex: pyrCfgs.length });
        pyrCfgs.push(c);
      };

      // 1. Downsample chain (restrict2x) from level 0 -> levels-1
      for (let lvl = 1; lvl < levels; lvl++) {
        const fine = dims[lvl - 1]!;
        const coarse = dims[lvl]!;
        addPyr('restrict2x', Math.ceil(coarse.w / 16), Math.ceil(coarse.h / 16), fine.cIn, coarse.cIn, otfBufs[0]!, dummy, {
          srcW: fine.w, srcH: fine.h, dstW: coarse.w, dstH: coarse.h,
          srcStride: fine.s, dstStride: coarse.s, padCells: fine.pad, coarsePadCells: coarse.pad,
          fullRadius: lvl === 1 ? sumsRadius : 0,
          coreRadius: 16,
          flags: lvl === 1 ? sumsFlag : 0,
          hfRadius,
          coarseW: 1, coarseH: 1, coarseStride: 1,
        });
      }

      // 2. Coarsest level convolution (either 512 Stockham FFT or conv64Rgb)
      let stockhamJob: { group: GPUBindGroup; offset: number; calls: Call[]; pipeSet: GPUComputePipeline[] } | undefined;
      const top = levels - 1;
      if (levels >= 2 && useStockhamCoarsest && pyr.stockhamOtf) {
        const cTop = dims[top]!;
        const nC = 512;
        const stepC = nC - 2 * rcCoarsest;
        const tilesXC = Math.ceil(cTop.w / stepC);
        const totalC = tilesXC * Math.ceil(cTop.h / stepC);
        const bytesC = (nC / 2 + 1) * nC * 8;
        const scratchC = work('pyr_scratch512', totalC * 3 * bytesC);
        const rootsC = work('roots', nC * 4, () =>
          Float32Array.from({ length: nC }, (_, i) => {
            const angle = (-2 * Math.PI * Math.floor(i / 2)) / nC;
            return i % 2 ? Math.sin(angle) : Math.cos(angle);
          }),
        );
        const trC = upload(pyr.stockhamOtf);
        const uFft = allocate(Math.ceil(192 / alignment) * alignment, GPUBufferUsage.UNIFORM);
        device.queue.writeBuffer(uFft, 0, new Int32Array([
          cTop.w, cTop.h, 0, 0, 0, 0, nC, 0, 0, 1, 0, cTop.s, 0, 0, stepC, tilesXC, tilesXC, totalC, rcCoarsest, totalC, 0,
        ]));
        const groupC = this.bind([uFft, cTop.cIn, cTop.cOut, scratchC, trC, dummy, rootsC, dummy, dummyAcc]);
        stockhamJob = {
          group: groupC,
          offset: 0,
          calls: [['rows3', nC, totalC, 1], ['columns', nC / 2 + 1, totalC, 3], ['finish3', stepC, totalC, 1]],
          pipeSet: this.pipelinesFor(nC),
        };
      }

      // 3. Upsample + convolve chain from coarsest conv64Rgb level down to native level 0
      const highestConv64 = useStockhamCoarsest ? levels - 2 : levels - 1;
      for (let lvl = highestConv64; lvl >= 0; lvl--) {
        const cur = dims[lvl]!;
        const hasCoarse = lvl < levels - 1;
        const coarse = hasCoarse ? dims[lvl + 1]! : undefined;
        const rCore = coreRadii[lvl]!;
        const stepL = 64 - 2 * rCore;
        const isNative = lvl === 0;
        const flags = (hasCoarse ? 1 : 0) | (isNative ? (layer > 0 ? 2 : 0) | 4 | (isPrimary ? 8 : 0) | sumsFlag : 0);
        addPyr(
          'conv64Rgb',
          Math.ceil(cur.w / stepL),
          Math.ceil(cur.h / stepL),
          cur.cIn,
          cur.cOut,
          otfBufs[lvl]!,
          coarse ? coarse.cOut : dummy,
          {
            srcW: cur.w, srcH: cur.h, dstW: cur.w, dstH: cur.h,
            srcStride: cur.s, dstStride: isNative ? width : cur.s,
            padCells: cur.pad, coarsePadCells: coarse ? coarse.pad : 0,
            fullRadius: isNative ? sumsRadius : 0,
            coreRadius: rCore,
            flags,
            hfRadius,
            coarseW: coarse ? coarse.w : 1,
            coarseH: coarse ? coarse.h : 1,
            coarseStride: coarse ? (lvl + 1 === top && useStockhamCoarsest ? coarse.w : coarse.s) : 1,
          },
        );
      }

      // 4. Dedicated high-occupancy bright-star exact-kernel gather on primary native level
      if (isPrimary && this.pyramidBrightEnable && levels >= 2) {
        addPyr('brightGather', Math.ceil(width / 32), Math.ceil(height / 32), this.input, this.result, otfBufs[0]!, dummy, {
          srcW: width, srcH: height, dstW: width, dstH: height,
          srcStride: this.stride, dstStride: width, padCells: 0, coarsePadCells: 0,
          fullRadius: sumsRadius, coreRadius: 16, flags: 16 | sumsFlag, hfRadius,
          coarseW: 1, coarseH: 1, coarseStride: 1,
        });
      }

      // Pack PyramidParams uniforms for this layer
      const uBytes = pyrCfgs.length * uStride;
      const uArr = new ArrayBuffer(uBytes);
      for (let i = 0; i < pyrCfgs.length; i++) {
        const c = pyrCfgs[i]!;
        const base = i * uStride;
        const u = new Uint32Array(uArr, base, 20);
        const s = new Int32Array(uArr, base, 20);
        const f = new Float32Array(uArr, base, 20);
        u[0] = c.srcW; u[1] = c.srcH;
        u[2] = c.dstW; u[3] = c.dstH;
        u[4] = c.srcStride; u[5] = c.dstStride;
        s[6] = c.padCells; s[7] = c.coarsePadCells;
        u[8] = c.fullRadius; u[9] = c.coreRadius;
        u[10] = c.flags; u[11] = c.hfRadius;
        u[12] = c.coarseW; u[13] = c.coarseH;
        u[14] = c.coarseStride; u[15] = this.maxBright;
        f[16] = interiorMassAA[0]; f[17] = interiorMassAA[1]; f[18] = interiorMassAA[2]; f[19] = 0;
      }
      const uPyr = allocate(uBytes, GPUBufferUsage.UNIFORM);
      device.queue.writeBuffer(uPyr, 0, uArr);

      const makePyrGroup = (src: GPUBuffer, dst: GPUBuffer, otf: GPUBuffer, coarse: GPUBuffer) =>
        device.createBindGroup({
          layout: this.pyramidLayout,
          entries: [
            { binding: 0, resource: { buffer: uPyr, size: 80 } },
            { binding: 1, resource: { buffer: src } },
            { binding: 2, resource: { buffer: dst } },
            { binding: 3, resource: { buffer: otf } },
            { binding: 4, resource: { buffer: sumsBuf } },
            { binding: 5, resource: { buffer: coarse } },
            { binding: 6, resource: { buffer: this.brightBuf } },
            { binding: 7, resource: { buffer: exactKBuf } },
          ],
        });

      const downCount = levels - 1;
      for (let i = 0; i < downCount; i++) {
        const d = pyrDispatches[i]!;
        this.jobs.push({
          layer,
          group: makePyrGroup(d.src, d.dst, d.otf, d.coarse),
          offset: d.cfgIndex * uStride,
          calls: [[d.stage, d.x, d.y, 1]],
        });
      }
      if (stockhamJob) {
        this.jobs.push({ layer, ...stockhamJob });
      }
      for (let i = downCount; i < pyrDispatches.length; i++) {
        const d = pyrDispatches[i]!;
        this.jobs.push({
          layer,
          group: makePyrGroup(d.src, d.dst, d.otf, d.coarse),
          offset: d.cfgIndex * uStride,
          calls: [[d.stage, d.x, d.y, 1]],
        });
      }
    }

    if (ghost) {
      const pupil = ghostPupil(ghost.camera, Math.max(8, Math.round(Math.min(width, height) * 0.036)));
      const side = Math.sqrt(pupil.length);
      const reflection = new Float32Array(3 + pupil.length);
      reflection.set(ghost.wavelengths.map((um) => 0.012 + 0.068 / (1 + (um / 0.56) ** 4)));
      reflection.set(pupil, 3);
      const uGhost = allocate(Math.ceil(192 / alignment) * alignment, GPUBufferUsage.UNIFORM);
      device.queue.writeBuffer(uGhost, 0, new Int32Array([width, height, 0, 0, side]));
      const ghostGroup = this.bind([uGhost, this.input, this.result, dummy, allocate(16), upload(reflection), dummy, dummy, dummyAcc]);
      this.jobs.push({
        layer: this.layers,
        group: ghostGroup,
        offset: 0,
        calls: [
          ['splitReflection', 1, 1, 1],
          ['reflectPupil', Math.ceil(side / 8), Math.ceil(side / 8), 1],
        ],
      });
    }
    return uSep;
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
    if (this.activePyramid && this.pyramidBrightEnable && !this.brightExtracted && !this.manualBrightStars) {
      enc.clearBuffer(this.brightBuf, 0, 4);
    }
    const pass = enc.beginComputePass({ label: 'Telescope PSF', timestampWrites });
    if (!this.layers) this.depositPoints(pass);
    for (const job of this.jobs) {
      if (job.layer !== layer) continue;
      const direct = raster && job.calls[0]?.[0] === 'separate';
      pass.setBindGroup(0, direct ? this.rasterGroup! : job.group, [job.offset]);
      const pipes = job.pipeSet ?? this.pipelines;
      for (const [stage, x, y, z] of job.calls) {
        pass.setPipeline(pipes[stages.indexOf(direct ? 'isolateRaster' : stage)]!);
        pass.dispatchWorkgroups(x, y, z);
      }
      if (job.calls[0]?.[0] === 'separate' && layer === this.layers) this.depositPoints(pass);
    }
    pass.end();
    this.brightExtracted = false;
  }

  /** Encode each dispatch as its own timestamped compute pass for per-stage profiling. */
  encodePerDispatch(enc: GPUCommandEncoder, querySet: GPUQuerySet, layer = this.layers): string[] {
    const labels: string[] = [];
    for (const job of this.jobs) {
      if (job.layer !== layer) continue;
      const pipes = job.pipeSet ?? this.pipelines;
      for (const [stage, x, y, z] of job.calls) {
        const i = 2 * labels.length;
        labels.push(`${stage}(${x}x${y}x${z})`);
        const pass = enc.beginComputePass({
          timestampWrites: { querySet, beginningOfPassWriteIndex: i, endOfPassWriteIndex: i + 1 },
        });
        pass.setBindGroup(0, job.group, [job.offset]);
        pass.setPipeline(pipes[stages.indexOf(stage)]!);
        pass.dispatchWorkgroups(x, y, z);
        pass.end();
      }
    }
    return labels;
  }

  /** Total GPU buffer bytes currently owned by the active plan + work pool (excluding input/result). */
  gpuMemoryBytes(): number {
    let bytes = this.brightBuf.size;
    for (const b of this.buffers) bytes += b.size;
    for (const b of this.pool.values()) bytes += b.size;
    return bytes;
  }
}

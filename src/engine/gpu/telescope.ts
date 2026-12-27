import { UniformWrites } from './uniform-writes';
import { InputSnapshot } from '../../core/input-snapshot';
import { heard } from '../../core/spawn';
import type { Lease } from './context';
import { logMessage } from '../../core/messages';
import { computePipeline } from './pipelines';
import { ghostPupil } from '../camera/observe/artefacts';
import shader from '../camera/shaders/telescope.wgsl?raw';
import pyramidShader from '../camera/shaders/telescope-pyramid.wgsl?raw';
import dustKnots from '../volume/shaders/dust-depths.wgsl?raw';
import brightShader from '../camera/shaders/telescope-bright.wgsl?raw';
import splatTypes from '../points/shaders/splat-types.wgsl?raw';
import abiWgsl from '../../generated/shaders/abi.wgsl?raw';
import constantsWgsl from '../../generated/shaders/constants.wgsl?raw';
import meterShader from '../camera/shaders/telescope-meter.wgsl?raw';
import splitShader from '../camera/shaders/telescope-split.wgsl?raw';
import floatPlanes from '../volume/shaders/light-planes-float.wgsl?raw';
import packedPlanes from '../volume/shaders/light-planes-packed.wgsl?raw';
import packedLight from '../volume/shaders/packed-light.wgsl?raw';
import meterBins from '../camera/shaders/meter-bins.wgsl?raw';
import records from '../shaders/scene-records.wgsl?raw';
import { resolveWgslModule } from './wgsl-modules';
import { computeCameraPixelScaleArcsec } from '../camera/camera-optics';
import type { OpticalGrid } from '../camera/observe/psf';
import { TelescopeWings, wingsPipes } from './telescope-wings';
import { buildTransferPlan, type TransferPlan } from './telescope-plan';
import type { PyramidTransfer } from './telescope-pyramid';
import { deviceMemoryBudget } from './memory-budget';
import { POINT_SOURCE_BYTES } from './scene-buffers';
import type { PointSourceBuffer } from '../point-source-buffer.gpu';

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
/** Stages of a split PSF (telescope-split.wgsl). */
type SplitStage = 'down2' | 'up2' | 'near2' | 'near2Meter';
type Stage = (typeof stages)[number] | SplitStage;
type Call = [Stage, number, number, number];
type Block = { dx: number; dy: number; transfer: GPUBuffer };
type Group = { first: number; count: number; transfer: GPUBuffer };
type Job = { layer: number; group: GPUBindGroup; meterGroup?: GPUBindGroup; offset: number; calls: Call[]; pipeSet?: StageSet };
type StageSet = { n: number; packed: boolean };
/** The last stages that can meter the image as they write it (telescope-meter.wgsl). */
type Metered = 'pinholeMeter' | 'finish3Meter' | 'near2Meter';
type Planes = [scene: GPUBuffer, result: GPUBuffer];
type Prefetch = { parts: unknown[]; at: number; step: number };
/** telescope.wgsl Params. */
const PARAM_BYTES = 256;
// CPU copies of recent transfer plans. One wide HST plan is about 80 MiB.
// A sixteenth of the memory budget: 256 MiB on a 4 GB desktop budget, 96 MiB
// on a phone.
const PLAN_CACHE_BYTES = Math.min(256 << 20, deviceMemoryBudget().budgetBytes / 16);

// Scene and result are separate so each tile sees the same unfiltered halo.
/** Made at its first use. */
const once = <T>(make: () => T) => { let made: { it: T } | undefined; return () => (made ??= { it: make() }).it; };

/**
 * The telescope's layouts and pipelines, one set a device: a picture of another size keeps them. Each pipeline is made when a plan first
 * asks for it, so nothing is compiled that the present optics do not use.
 */
class TelescopePipes {
  private static readonly all = new WeakMap<GPUDevice, TelescopePipes>();
  static of(device: GPUDevice, lease?: Lease): TelescopePipes {
    let set = this.all.get(device);
    if (!set) this.all.set(device, set = new TelescopePipes(device));
    if (lease) set.lease = lease;
    return set;
  }
  private lease?: Lease;
  readonly layout: GPUBindGroupLayout;
  readonly pyramidLayout: GPUBindGroupLayout;
  readonly brightExtractLayout: GPUBindGroupLayout;
  readonly meterLayouts: [image: GPUBindGroupLayout, meter: GPUBindGroupLayout];
  readonly pointLayout: GPUBindGroupLayout;
  readonly brightExtract: () => GPUComputePipeline;
  readonly stageFor: (stage: (typeof stages)[number], n: number, packed: boolean) => GPUComputePipeline;
  readonly splitFor: (stage: SplitStage, reach: number, packed: boolean) => GPUComputePipeline;
  readonly meterFor: (stage: Exclude<Metered, 'near2Meter'>, n: number, packed: boolean) => GPUComputePipeline;
  readonly deposit: () => GPUComputePipeline;
  readonly mergeDeposits: (packed: boolean) => GPUComputePipeline;
  /** What `ask` asks for and is not made yet, and making it for a picture that waits. */
  readonly missing: (ask: (set: TelescopePipes) => void) => [string, () => GPUComputePipelineDescriptor][];
  /** One after another is tried; what the compiler refuses is kept in `broken`, with its words. */
  readonly make: (list: [string, () => GPUComputePipelineDescriptor][]) => Promise<void>;
  readonly broken = new Map<string, string>();
  /** Make what `ask` asks for in the background, one after another. */
  readonly warm: (ask: (set: TelescopePipes) => void) => Promise<void>;

  private constructor(device: GPUDevice) {
    const pipeline = (descriptor: GPUComputePipelineDescriptor) => {
      const create = () => device.createComputePipeline(descriptor), { lease } = this;
      return lease?.active ? lease.scope(`Telescope pipeline ${descriptor.compute.entryPoint}`, create) : create();
    };
    const cache = new Map<string, GPUComputePipeline>();
    let ahead: [string, () => GPUComputePipelineDescriptor][] | null = null;
    const get = (key: string, plan: () => GPUComputePipelineDescriptor): GPUComputePipeline => {
      const made = cache.get(key);
      if (made) return made;
      if (ahead) { ahead.push([key, plan]); return undefined!; }
      const pipe = pipeline(plan());
      cache.set(key, pipe);
      return pipe;
    };
    this.missing = ask => {
      const list = ahead = [] as [string, () => GPUComputePipelineDescriptor][];
      try { ask(this); } finally { ahead = null; }
      return list;
    };
    const make = async ([key, plan]: [string, () => GPUComputePipelineDescriptor], urgent: boolean) => {
      if (cache.has(key) || this.broken.has(key)) return;
      const d = plan(), pipe = await computePipeline(device, `telescope ${d.compute.entryPoint}`, d, urgent)
        .catch((error: unknown) => { this.broken.set(key, error instanceof Error ? error.message : String(error)); return null; });
      if (!pipe) return;
      // A frame may have needed it meanwhile and made its own.
      if (!cache.has(key)) cache.set(key, pipe);
    };
    this.make = async list => { await Promise.all(new Map(list.map(x => [x[0], make(x, true)])).values()); };
    this.warm = async ask => { for (const x of this.missing(ask)) await make(x, false); };
    const sources = {
      'engine/camera/shaders/telescope.wgsl': shader,
      'engine/volume/shaders/light-planes-float.wgsl': floatPlanes,
      'engine/camera/shaders/telescope-meter.wgsl': meterShader,
      'engine/camera/shaders/telescope-split.wgsl': splitShader,
      'engine/camera/shaders/meter-bins.wgsl': meterBins,
      'engine/points/shaders/splat-types.wgsl': splatTypes,
      'generated/shaders/abi.wgsl': abiWgsl,
      'generated/shaders/constants.wgsl': constantsWgsl,
      'engine/shaders/scene-records.wgsl': records,
    };
    // The same shaders over either format of the two planes.
    const packedSources = { ...sources, 'engine/volume/shaders/light-planes-float.wgsl': packedPlanes, 'engine/volume/shaders/packed-light.wgsl': packedLight };
    const modules = new Map<string, GPUShaderModule>();
    // `size`: WebKit cannot specialise one module with two values of the same override, so each value has a module of its own.
    const moduleFor = (entry: string, packed: boolean, size = 0) => {
      const key = `${entry}:${packed}:${size}`;
      let made = modules.get(key);
      if (!made) modules.set(key, made = device.createShaderModule({ label: `telescope ${entry}`, code: resolveWgslModule(entry, packed ? packedSources : sources) }));
      return made;
    };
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
    const pyramidModule = once(() => device.createShaderModule({ label: 'telescope pyramid', code: pyramidShader }));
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
    const brightModule = () => device.createShaderModule({
      label: 'telescope bright',
      code: resolveWgslModule('engine/camera/shaders/telescope-bright.wgsl', {
        'engine/camera/shaders/telescope-bright.wgsl': brightShader,
        'engine/points/shaders/splat-types.wgsl': splatTypes,
        'engine/volume/shaders/dust-depths.wgsl': dustKnots,
        'generated/shaders/abi.wgsl': abiWgsl,
        'generated/shaders/constants.wgsl': constantsWgsl,
        'engine/shaders/scene-records.wgsl': records,
      }),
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
        { binding: 13, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'unfilterable-float' } },
        { binding: 14, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'unfilterable-float' } },
      ],
    });
    const brightLayout = device.createPipelineLayout({ bindGroupLayouts: [this.brightExtractLayout] });
    this.brightExtract = () => get('bright', () => ({
      layout: brightLayout,
      compute: { module: brightModule(), entryPoint: 'extractBrightStars' },
    }));
    // Six storage buffers: scene, result, scratch, sums, roots and the bins.
    const entry = (binding: number, type: GPUBufferBindingType, hasDynamicOffset = false) =>
      ({ binding, visibility: GPUShaderStage.COMPUTE, buffer: { type, hasDynamicOffset } });
    this.meterLayouts = [
      device.createBindGroupLayout({ entries: [entry(0, 'uniform', true), entry(1, 'storage'), entry(2, 'storage'),
        entry(3, 'storage'), entry(5, 'read-only-storage'), entry(6, 'read-only-storage')] }),
      device.createBindGroupLayout({ entries: [entry(0, 'uniform'), entry(1, 'uniform'), entry(2, 'storage')] }),
    ];
    const meterLayout = device.createPipelineLayout({ bindGroupLayouts: this.meterLayouts });
    this.meterFor = (stage, n, packed) => {
      const key = `${stage}:${stage === 'pinholeMeter' ? '' : n}:${packed}`;
      return get(key, () => ({ layout: meterLayout, compute: { module: moduleFor('engine/camera/shaders/telescope-meter.wgsl', packed, stage === 'finish3Meter' ? n : 0), entryPoint: stage,
        constants: stage === 'finish3Meter' ? { N: n, LANES: n / 4 } : undefined } }));
    };
    this.splitFor = (stage, reach, packed) => {
      const near = stage === 'near2' || stage === 'near2Meter', key = `${stage}:${near ? reach : ''}:${packed}`;
      return get(key, () => ({ layout: stage === 'near2Meter' ? meterLayout : layout, compute: { module: moduleFor('engine/camera/shaders/telescope-split.wgsl', packed, near ? reach : 0), entryPoint: stage,
        constants: near ? { REACH: reach } : undefined } }));
    };
    this.stageFor = (stage, n, packed) => {
      const pyramid = stage === 'restrict2x' || stage === 'conv64Rgb' || stage === 'brightGather';
      const sized = stage === 'rows3' || stage === 'columns' || stage === 'finish3';
      const planes = packed && ['pinhole', 'rows3', 'finish3'].includes(stage);
      const key = `${stage}:${sized ? n : ''}:${planes}`;
      return get(key, () => (pyramid ? { layout: pyrLayout, compute: { module: pyramidModule(), entryPoint: stage } } : {
        layout, compute: { module: moduleFor('engine/camera/shaders/telescope.wgsl', planes, sized ? n : 0), entryPoint: stage,
          constants: sized ? { N: n, LANES: stage === 'columns' && (n === 256 || n === 512) ? n / 8 : n / 4 } : undefined },
      }));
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
    const pointPipeline = (entryPoint: string, packed = false) =>
      get(`${entryPoint}:${packed}`, () => ({ layout: pointLayout, compute: { module: moduleFor('engine/camera/shaders/telescope.wgsl', packed), entryPoint } }));
    this.deposit = () => pointPipeline('deposit');
    this.mergeDeposits = packed => pointPipeline('mergeDeposits', packed);
  }
}

/** What a real telescope draws a moving or still view with (telescope-plan.ts: a split or a single transform), before anybody picks one. */
export const warmLater = (device: GPUDevice) => TelescopePipes.of(device).warm(p => {
  for (const stage of ['down2', 'up2'] as const) p.splitFor(stage, 0, true);
  for (const reach of [2, 3]) { p.splitFor('near2Meter', reach, true); p.splitFor('near2', reach, true); }
  for (const stage of ['rows3', 'columns', 'finish3'] as const) p.stageFor(stage, 256, true);
  p.meterFor('finish3Meter', 256, true);
});

// Keep transfer functions and dispatch plans resident across camera motion.
export class TelescopePass {
  // Direct display frames never render to the intermediate scene texture.
  private target?: GPUTexture;
  get scene() {
    return this.target ??= this.device.createTexture({
      label: 'telescope picture',
      size: [this.width, this.height],
      format: 'rgba32float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
  }

  releaseScene() {
    this.target?.destroy();
    this.target = undefined;
  }
  // Film bypasses the telescope. Its transient passes may borrow both
  // planes until the next telescope dispatch, including row padding.
  // prepare() replaces them when the format changes.
  input!: GPUBuffer;
  result!: GPUBuffer;
  private readonly stride: number;
  private readonly pipes: TelescopePipes;
  private readonly brightExtractParams: GPUBuffer;
  private pyrSumsExactBuf?: GPUBuffer;
  private pyrEnvKBuf?: GPUBuffer;
  private brightExtracted = false;
  readonly brightBuf: GPUBuffer;
  readonly maxBright = 16384;
  /**
   * Flux over the display's white span above which an unresolved star takes the
   * exact kernel. Below it the pyramid's own kernel error stays under two display
   * levels at every subpixel phase (JWST NIRCam, the worst wide camera).
   */
  brightThresh = 8;
  /** Active pyramid transfer metadata (sumsExact, envK, rEe998, hfRadius) when pyramid is active. */
  activePyramid?: PyramidTransfer;
  /** Number of supplementary filter layers active on the prepared plan (0 for single-layer frames). */
  get layerCount() {
    return this.layers;
  }
  /** Transform length and plane format of the plan's own stages. */
  private stages: StageSet = { n: 256, packed: false };
  private meterGroup?: GPUBindGroup;
  /** Of the prepared plan: its last pass can fill the light meter's bins. */
  private meterStage?: { stage: Metered; n: number };
  /**
   * Of the prepared plan: input and result hold one packed word per pixel
   * (packed-light.wgsl), not four floats. Only live frames of one layer do.
   */
  packed = false;
  /** The last encode filled the light meter's bins. */
  metered = false;
  private buffers: GPUBuffer[] = [];
  // Work buffers keyed by role and size. A new plan of the same shape,
  // such as the next zoom step, keeps them instead of reallocating.
  private pool = new Map<string, GPUBuffer>();
  private jobs: Job[] = [];
  private key = '';
  private readonly brightUniform = new UniformWrites();
  private readonly planInputs = new InputSnapshot();
  get planKey() { return this.key; }
  private readonly pupils = new Map<string, Float32Array>();
  private points?: GPUBuffer;
  private pointGroup?: GPUBindGroup;
  private readonly pointParams: GPUBuffer;
  private deposits?: GPUBuffer;
  private rasterBindings?: GPUBuffer[];
  private raster?: GPUBuffer;
  private rasterGroup?: GPUBindGroup;
  private count = 0;
  /** Far wings of the brightest light, when the instrument has them. */
  private wings?: TelescopeWings;
  /** Core taps of the prepared split PSF. */
  private reach = 0;
  private layers = 0;
  private family = '';
  private kernelScale = 0;
  private readonly plans = new Map<string, TransferPlan>();
  private planBytes = 0;
  private worker?: Worker | null;
  private inflight?: string;
  private queued?: { key: string; grid: OpticalGrid; first: boolean };
  /** Plans on the way from Gaussians to the finished one: one a frame. */
  private steps?: { key: string; plans: TransferPlan[] };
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
    this.pointParams = device.createBuffer({
      label: 'telescope points',
      size: PARAM_BYTES,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.stride = Math.ceil(width / 16) * 16;
    this.sizePlanes(false);
    this.brightBuf = device.createBuffer({
      label: 'bright stars',
      size: 16 + this.maxBright * 32,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    this.brightExtractParams = device.createBuffer({
      label: 'bright stars, settings',
      size: 48,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.pipes = TelescopePipes.of(device, lease);
  }

  /** The light meter's camera, program and bins, for encode({ meter }). */
  bindMeter(obs: GPUBuffer, program: GPUBuffer, bins: GPUBuffer) {
    this.meterGroup = this.device.createBindGroup({ layout: this.pipes.meterLayouts[1],
      entries: [obs, program, bins].map((buffer, binding) => ({ binding, resource: { buffer } })) });
  }

  destroy() {
    this.worker?.terminate();
    this.worker = null;
    this.plans.clear();
    this.pupils.clear();
    this.pointParams.destroy();
    this.brightBuf.destroy();
    this.brightExtractParams.destroy();
    this.wings?.destroy();
    this.deposits?.destroy();
    this.releaseScene();
    this.input.destroy();
    this.result.destroy();
    for (const buffer of this.buffers) buffer.destroy();
    for (const buffer of this.pool.values()) buffer.destroy();
  }

  // Choose the planes' format. Film needs full floats. Nothing but an image
  // is ever in the result: the display takes what is there for the picture.
  sizePlanes(packed: boolean) {
    const pixels = this.stride * this.height;
    if (this.input && this.packed === packed) return;
    this.packed = packed;
    this.input?.destroy();
    this.result?.destroy();
    this.input = this.device.createBuffer({ label: 'telescope light', size: pixels * (packed ? 4 : 16), usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC | GPUBufferUsage.STORAGE });
    this.result = this.device.createBuffer({ label: 'telescope flux', size: pixels * (packed ? 4 : 16), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    this.points = this.pointGroup = undefined;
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
    this.dropPyramid();
  }

  // The star extraction binds plan buffers: forget them with the plan.
  private dropPyramid() {
    this.activePyramid = this.pyrSumsExactBuf = this.pyrEnvKBuf = undefined;
    this.brightExtracted = false;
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
    const optics = [
      ghost,
      grid.bypass, grid.monochromatic, grid.farWings,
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
    ];
    // Live frames may trim the far wing and coarsen a smooth PSF. Keep
    // the exact plan of a still meanwhile, as for any change of scale.
    const parts = [kernelScale, ...optics, deferred];
    const key = this.planInputs.json(parts);
    if (key === this.key) {
      // A zoom reversal may return to the active scale before the reply.
      this.wanted = undefined;
      this.queued = undefined;
      return this.preparePoints(points);
    }
    const at = 0;
    const family = JSON.stringify(optics);
    const kernelGrid = { ...grid, pixelScaleArcsec: kernelScale };
    // Gaussians, or one of the steps from them to the finished plan, are in use.
    const drafted = this.key.startsWith('draft ');
    const next = drafted && deferred && this.steps?.key === key ? this.steps.plans.shift() : undefined;
    let plan = this.plans.get(key), draft = !!next;
    if (next) {
      plan = next;
      this.wanted = key;
      // The next step belongs to the next frame.
      queueMicrotask(() => { if (this.wanted === key && (this.steps?.plans.length || this.plans.has(key))) this.onPlan?.(); });
    } else if (plan) {
      this.plans.delete(key);
      this.plans.set(key, plan);
    } else {
      // Only a change of scale keeps the plan in use meanwhile. A new
      // instrument, survey or mode is never drawn with the previous one.
      // Keep the previous plan only within a quarter octave of its scale.
      // A jump, such as a new framing, is drawn with the right PSF at once.
      const near = this.key && family === this.family &&
        Math.abs(Math.log2(kernelScale / this.kernelScale)) <= .25;
      // Real optics take seconds. Meanwhile draw Gaussians of the delivered width.
      if (deferred && (near || !camera.virtualCamera)) {
        const step = near ? Math.sign(kernelScale - this.kernelScale) : 0;
        if (this.request(key, kernelGrid, { parts, at, step }, !near || drafted)) {
          if (near) return this.preparePoints(points);
          draft = true;
        }
      }
      plan = buildTransferPlan(kernelGrid, width, height, device.limits, this.pupils, deferred, draft);
      if (!draft) this.store(key, plan);
    }
    if (!draft) this.wanted = undefined;
    this.key = '';
    // A virtual camera has no wings by design, and supplementary filters leave no plane with all the light.
    if (grid.bypass || grid.farWings === false || camera.virtualCamera || grid.supplements?.length) {
      this.wings?.destroy();
      this.wings = undefined;
    } else {
      this.wings ??= new TelescopeWings(device, width, height, this.stride);
      this.wings.prepare(camera, wavelengths, kernelScale, plan.pyramid?.fullRadius ?? plan.wing?.fullRadius ?? Math.max(1, plan.r * 2 ** (plan.split?.levels ?? 0)));
    }
    for (const buffer of this.buffers) buffer.destroy();
    this.buffers = [];
    this.jobs = [];

    const create = (size: number, usage = GPUBufferUsage.STORAGE) => {
      if (size > device.limits.maxBufferSize ||
          ((usage & GPUBufferUsage.STORAGE) && size > device.limits.maxStorageBufferBindingSize)) {
        throw new RangeError('Telescope buffer exceeds the graphics budget');
      }
      return device.createBuffer({ label: 'telescope settings', size, usage: usage | GPUBufferUsage.COPY_DST });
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
      // Layers of one plan run in turn and share their planes.
      let buffer = kept.get(key) ?? this.pool.get(key);
      if (!buffer) {
        buffer = create(size);
        if (fill) device.queue.writeBuffer(buffer, 0, fill());
      }
      kept.set(key, buffer);
      return buffer;
    };
    this.layers = grid.supplements?.length ?? 0;
    const dummy = work('dummy', POINT_SOURCE_BYTES);
    // Stands in for a writable binding: a pass may not also read that buffer.
    const unused = work('unused', 16);
    const isolated = work('isolated', this.layers ? width * height * 16 : 16);
    const { r, n, step } = plan;
    this.dropPyramid();
    // A later stage would change the image after it was metered. At 1024 the
    // two transform lines already fill the workgroup memory limit.
    const { split } = plan;
    this.reach = split?.cores.length ? split.cores[0]!.length > 6 ? 3 : 2 : 0;
    this.sizePlanes(deferred && !this.layers && !ghost && !plan.pyramid && !plan.wing);
    this.meterStage = this.layers || ghost || plan.pyramid || plan.wing ? undefined
      : split ? { stage: 'near2Meter', n: this.reach }
      : n > 512 ? undefined
      : { stage: r ? 'finish3Meter' : 'pinholeMeter', n };
    if (plan.pyramid) {
      this.activePyramid = plan.pyramid;
      const pyrLayers = plan.pyramidLayers ?? [plan.pyramid];
      const uSep = this.buildPyramid(
        pyrLayers,
        allocate,
        work,
        upload,
        dummy,
        unused,
        isolated,
        ghost ? { camera, wavelengths } : undefined,
      );
      for (const [k, buffer] of this.pool) if (!kept.has(k)) buffer.destroy();
      this.pool = kept;
      this.rasterBindings = uSep
        ? [uSep, this.input, this.result, unused, dummy, dummy, dummy, dummy, isolated]
        : undefined;
      this.raster = undefined;
      this.rasterGroup = undefined;
      this.preparePoints(points);
      this.key = draft ? 'draft ' + key : key;
      this.family = family;
      this.kernelScale = kernelScale;
      return;
    }
    this.stages = { n, packed: this.packed };
    // Grids of a split PSF: each level halves the last. The transforms see
    // only the coarsest one.
    const grids = [{ w: width, h: height, stride: this.stride }];
    for (let l = 0; l < (split?.levels ?? 0); l++) {
      const w = Math.ceil(grids[l]!.w / 2);
      grids.push({ w, h: Math.ceil(grids[l]!.h / 2), stride: Math.ceil(w / 16) * 16 });
    }
    const { w: gw, h: gh, stride: gstride } = grids.at(-1)!;
    // A single layer's cells may wait in the result, which the last pass overwrites.
    const cells = grids.map(({ h, stride }, l) => l === 0 ? this.input
      : l === 1 && !this.layers ? this.result : work('cells ' + l, stride * h * (this.packed ? 4 : 16)));
    const blurred = grids.map(({ w, h }, l) => l === 0 ? this.result : work('blurred ' + l, w * h * 16));
    const planes: Planes = [cells.at(-1)!, blurred.at(-1)!];
    const tiles = Math.ceil(gw / step);
    const outputs = tiles * Math.ceil(gh / step);
    const bytes = (n / 2 + 1) * n * 8;
    const channels = 3;
    const mobileTiles = Math.max(1, Math.floor(2 * 512 * 512 / (n * n)));
    const capacity = Math.min(
      outputs,
      this.spare ? mobileTiles : outputs,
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
      for (let l = 1; l < grids.length; l++) {
        const from = grids[l - 1]!, to = grids[l]!;
        jobs.push({ layer, resources: [dummy, dummy, isolated], index: params.length, planes: [cells[l - 1]!, cells[l]!],
          calls: [['down2', Math.ceil(to.w / 8), Math.ceil(to.h / 8), 1]] });
        params.push([from.w, from.h, 0, 0, to.w, to.h, 0, 0, 0, 0, 0, from.stride, layer, this.layers, 0, to.stride]);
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
          Number(!!split && gw * gh < (2 * r + 2) ** 2),
          0,
          n,
          0,
          plan.wing?.fullRadius ?? r,
          Number(!!split || firstLayer),
          0,
          gstride,
          layer,
          this.layers,
          step,
          tiles,
          tiles,
          batch,
          (n - step) / 2,
          batch,
          0,
          Number(!!split),
        ]);
      }
      for (let l = grids.length - 1; l > 1; l--) {
        const from = grids[l]!, to = grids[l - 1]!;
        jobs.push({ layer, resources: [dummy, blurred[l]!, isolated], index: params.length, planes: [unused, blurred[l - 1]!],
          calls: [['up2', Math.ceil(to.w / 8), Math.ceil(to.h / 8), 1]] });
        params.push([to.w, to.h, 0, 0, from.w, from.h, 0, 0, 0, 0, 0, 0, 0, 0, 0, from.w]);
      }
      if (split) {
        const cell = grids[1]!, core = split.cores[layer] ?? [];
        jobs.push({ layer, resources: [dummy, blurred[1]!, isolated], index: params.length,
          calls: [['near2', Math.ceil(width / 16), Math.ceil(height / 8), 1]] });
        params.push([width, height, 0, 0, cell.w, cell.h, 0, 0, 0, Number(firstLayer), 0, this.stride, layer, this.layers, 0, cell.w,
          0, 0, 0, 0, 0, 0, 0, 0, ...new Int32Array(Float32Array.from(core.flatMap(w => [...w, 0])).buffer)]);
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
    const stride = Math.ceil(PARAM_BYTES / alignment) * alignment;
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
      const last = calls.at(-1)![0];
      const meterGroup = this.meterStage?.stage === last + 'Meter'
        ? device.createBindGroup({ layout: this.pipes.meterLayouts[0], entries: [0, 1, 2, 3, 5, 6].map(binding => ({
          binding, resource: { buffer: buffers[binding]!, size: binding ? undefined : PARAM_BYTES } })) })
        : undefined;
      this.jobs.push({ layer, group, meterGroup, offset: index * stride, calls });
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
    this.key = draft ? 'draft ' + key : key;
    this.family = family;
    this.kernelScale = kernelScale;
  }

  /** Shaders of the prepared plan are being made. */
  making = false;
  /**
   * Whether shaders of the prepared plan are still being made. They are asked for here, and onPlan calls when they are there: meanwhile the
   * picture on screen stays, and no frame stalls. One that cannot be made is left to the frame, which says what is wrong with it.
   */
  hold(): boolean {
    if (this.making) return true;
    const { pipes } = this, needed = pipes.missing(p => {
      for (const job of this.jobs) {
        const set = job.pipeSet ?? this.stages, { stage: metered, n = 0 } = this.meterStage ?? {};
        for (const [stage] of job.calls) {
          if (this.meterGroup && job.meterGroup && metered === stage + 'Meter') { if (metered === 'near2Meter') p.splitFor(metered, n, this.packed); else p.meterFor(metered, n, this.packed); }
          else if (stage === 'down2' || stage === 'up2' || stage === 'near2' || stage === 'near2Meter') p.splitFor(stage, this.reach, this.packed);
          else { if (stage === 'separate') p.stageFor('isolateRaster', set.n, set.packed); p.stageFor(stage, set.n, set.packed); }
        }
      }
      if (this.pointGroup) { p.deposit(); p.mergeDeposits(this.packed); }
      if (this.activePyramid) p.brightExtract();
    }), list = needed.filter(([key]) => !pipes.broken.has(key)), refused = needed.find(([key]) => pipes.broken.has(key));
    this.cannot = refused ? pipes.broken.get(refused[0])! : '';
    if (this.cannot) this.onRefused?.(this.cannot);
    const wings = wingsPipes(this.device), wanted = this.wings && !this.layers && !wings.has(this.packed);
    if (!list.length && (!wanted || this.failed)) return false;
    this.making = true;
    // What the compiler refuses is kept with its words (`broken`), and the light goes on without the blur (`cannot`). The far wings are only left out.
    heard(Promise.all([pipes.make(list), wanted && !this.failed && wings.make(this.packed)]).catch((e: unknown) => { this.failed = true; this.onRefused?.(e instanceof Error ? e.message : String(e)); })
      .then(() => { this.making = false; this.onPlan?.(); }), 'The picture could not go on once the telescope\'s shaders were made');
    return true;
  }
  private failed = false;
  /** Why the prepared plan cannot be drawn: the compiler's words on a shader it needs. Another plan may do without that shader. */
  cannot = '';
  /** Hears of every shader that could not be made. */
  onRefused?: (why: string) => void;

  /** Whether the input alone is the picture's light: not where several filters are laid over each other, nor with stars of a list of their own. */
  get copies() { return this.layers === 0 && !this.pointGroup; }
  /** The light as it came in, without the blur: straight copies, so that no shader can fail. The input's rows are padded, the result's are not. */
  encodePlain(enc: GPUCommandEncoder) {
    const cell = this.packed ? 4 : 16, { width, height, stride } = this;
    this.metered = false;
    if (width === stride) enc.copyBufferToBuffer(this.input, 0, this.result, 0, width * height * cell);
    else for (let y = 0; y < height; y++) enc.copyBufferToBuffer(this.input, y * stride * cell, this.result, y * width * cell, width * cell);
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

  private request(key: string, grid: OpticalGrid, next: Prefetch, first: boolean): boolean {
    if (this.worker === null || typeof Worker === 'undefined') return false;
    if (!this.worker) {
      try {
        this.worker = new Worker(new URL('./telescope-worker.ts', import.meta.url), { type: 'module' });
      } catch {
        this.worker = null;
        return false;
      }
      this.worker.onmessage = ({ data }: MessageEvent<{ key: string; plan: TransferPlan; first?: boolean }>) => {
        if (data.first) {
          if (this.steps?.key !== data.key) this.steps = { key: data.key, plans: [] };
          this.steps.plans.push(data.plan);
          if (data.key === this.wanted) this.onPlan?.();
          return;
        }
        this.inflight = undefined;
        this.store(data.key, data.plan);
        const queued = this.queued;
        this.queued = undefined;
        if (queued && !this.plans.has(queued.key)) this.post(queued.key, queued.grid, queued.first);
        else this.prefetch();
        if (data.key === this.wanted) this.onPlan?.();
      };
      this.worker.onerror = this.worker.onmessageerror = (event: Event) => {
        event.preventDefault?.();
        // Live plans then build on the main thread for the rest of the session.
        logMessage(`Telescope plan worker failed: ${(event as ErrorEvent).message ?? event.type}; building plans on the main thread`, 'warning');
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
      this.queued = { key, grid, first };
      return true;
    }
    return this.post(key, grid, first);
  }

  private post(key: string, grid: OpticalGrid, first = false) {
    const { maxStorageBufferBindingSize, maxBufferSize } = this.device.limits;
    try {
      this.worker!.postMessage({ key, grid, width: this.width, height: this.height,
        limits: { maxStorageBufferBindingSize, maxBufferSize }, approximate: true, first });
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
      layout: this.pipes.layout,
      entries: buffers.map((buffer, binding) => ({
        binding,
        resource: { buffer, size: binding === 0 ? PARAM_BYTES : undefined },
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
          label: 'telescope deposits',
          size: this.width * this.height * 9 * Uint32Array.BYTES_PER_ELEMENT,
          usage: GPUBufferUsage.STORAGE,
        });
        this.pointGroup = this.device.createBindGroup({
          layout: this.pipes.pointLayout,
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

  private writeBrightParams(count: number) {
    const pyr = this.activePyramid!;
    const raw = new ArrayBuffer(48);
    new Uint32Array(raw).set([this.width, this.height, count, this.maxBright,
      pyr.sumsRadius, pyr.sumsStride, pyr.hfRadius, pyr.rEe998]);
    new Float32Array(raw)[8] = this.brightThresh;
    this.brightUniform.write(this.device.queue, this.brightExtractParams, 0, new Uint32Array(raw));
  }

  private depositPoints(pass: GPUComputePassEncoder) {
    if (!this.pointGroup) return;
    pass.setBindGroup(0, this.pointGroup);
    pass.setPipeline(this.pipes.deposit());
    pass.dispatchWorkgroups(Math.ceil(this.count / 64));
    pass.setPipeline(this.pipes.mergeDeposits(this.packed));
    pass.dispatchWorkgroups(Math.ceil(this.width / 8), Math.ceil(this.height / 8));
  }

  /**
   * Move bright unresolved stars from the raster's `proj_prims` to the exact-kernel gather
   * (after `dustVolumePass`, before the raster). A star without a list slot stays in the raster.
   */
  encodeExtractBrightStars(
    enc: GPUCommandEncoder,
    args: {
      obsBuf: GPUBuffer;
      projPrimsBuf: GPUBuffer;
      tileBoundsBuf: GPUBuffer;
      autoExpStateBuf: GPUBuffer;
      dvViews: [GPUTextureView, GPUTextureView, GPUTextureView];
      layerViews: [GPUTextureView, GPUTextureView];
      activeSlots: number;
    },
  ) {
    if (!this.activePyramid || !this.pyrSumsExactBuf || !this.pyrEnvKBuf) return;
    enc.clearBuffer(this.brightBuf, 0, 4);
    this.brightExtracted = true;
    if (args.activeSlots <= 0) return;
    this.writeBrightParams(args.activeSlots);
    const bg = this.device.createBindGroup({
      layout: this.pipes.brightExtractLayout,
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
        { binding: 13, resource: args.layerViews[0] },
        { binding: 14, resource: args.layerViews[1] },
      ],
    });
    const pass = enc.beginComputePass({ label: 'Telescope bright-star extract' });
    pass.setPipeline(this.pipes.brightExtract());
    pass.setBindGroup(0, bg);
    pass.dispatchWorkgroups(Math.ceil(args.activeSlots / 64));
    pass.end();
  }

  private buildPyramid(
    pyrLayers: PyramidTransfer[],
    allocate: (size: number, usage?: GPUBufferUsageFlags) => GPUBuffer,
    work: (role: string, size: number, fill?: () => Float32Array<ArrayBuffer>) => GPUBuffer,
    upload: (data: Float32Array<ArrayBuffer>) => GPUBuffer,
    dummy: GPUBuffer,
    unused: GPUBuffer,
    isolated: GPUBuffer,
    ghost?: { camera: OpticalGrid['camera']; wavelengths: readonly number[] },
  ): GPUBuffer | undefined {
    const { device, width, height } = this;
    const alignment = device.limits.minUniformBufferOffsetAlignment;
    const uStride = Math.ceil(80 / alignment) * alignment;
    const sepStride = Math.ceil(PARAM_BYTES / alignment) * alignment;
    this.stages = { n: 256, packed: false };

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
        const sepGroup = this.bind([uSep, this.input, this.result, unused, dummy, dummy, dummy, dummy, isolated]);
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
      // Bright stars leave the raster only without filter layers
      // (extractBrightStarsPass), and nothing else reads the exact kernel.
      const gather = isPrimary && !this.layers;
      const exactKBuf = gather ? upload(pyr.exactKernel) : dummy;
      if (gather) {
        this.pyrSumsExactBuf = upload(pyr.sumsExact);
        this.pyrEnvKBuf = upload(pyr.envK);
      }
      const sumsFlag = Math.log2(sumsStride) << 5;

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

      // 2. Coarsest level convolution (a 512 or 1024 Stockham FFT, or conv64Rgb)
      let stockhamJob: { group: GPUBindGroup; offset: number; calls: Call[]; pipeSet: StageSet } | undefined;
      const top = levels - 1;
      if (levels >= 2 && useStockhamCoarsest && pyr.stockhamOtf) {
        const cTop = dims[top]!;
        const nC = pyr.stockhamN;
        const stepC = nC - 2 * rcCoarsest;
        const tilesXC = Math.ceil(cTop.w / stepC);
        const totalC = tilesXC * Math.ceil(cTop.h / stepC);
        const bytesC = (nC / 2 + 1) * nC * 8;
        const scratchC = work('pyr_scratch', totalC * 3 * bytesC);
        const rootsC = work('roots', nC * 4, () =>
          Float32Array.from({ length: nC }, (_, i) => {
            const angle = (-2 * Math.PI * Math.floor(i / 2)) / nC;
            return i % 2 ? Math.sin(angle) : Math.cos(angle);
          }),
        );
        const trC = upload(pyr.stockhamOtf);
        const uFft = allocate(Math.ceil(PARAM_BYTES / alignment) * alignment, GPUBufferUsage.UNIFORM);
        device.queue.writeBuffer(uFft, 0, new Int32Array([
          cTop.w, cTop.h, 0, 0, 0, 0, nC, 0, 0, 1, 0, cTop.s, 0, 0, stepC, tilesXC, tilesXC, totalC, rcCoarsest, totalC, 0,
        ]));
        const groupC = this.bind([uFft, cTop.cIn, cTop.cOut, scratchC, trC, dummy, rootsC, dummy, dummyAcc]);
        stockhamJob = {
          group: groupC,
          offset: 0,
          calls: [['rows3', nC, totalC, 1], ['columns', nC / 2 + 1, totalC, 3], ['finish3', stepC, totalC, 1]],
          pipeSet: { n: nC, packed: false },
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
      if (gather) {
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
          layout: this.pipes.pyramidLayout,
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
      const uGhost = allocate(Math.ceil(PARAM_BYTES / alignment) * alignment, GPUBufferUsage.UNIFORM);
      device.queue.writeBuffer(uGhost, 0, new Int32Array([width, height, 0, 0, side]));
      const ghostGroup = this.bind([uGhost, this.input, this.result, unused, allocate(16), upload(reflection), dummy, dummy, dummyAcc]);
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

  get hasWings() {
    return Boolean(this.wings);
  }

  /** After encode, with the light meter's state of the same picture. */
  encodeWings(enc: GPUCommandEncoder, exposure: GPUBuffer, obs: GPUBuffer) {
    this.wings?.encode(enc, this.packed, this.input, this.result, exposure, obs);
  }

  encode(
    enc: GPUCommandEncoder,
    timestampWrites?: GPUComputePassTimestampWrites,
    layer = this.layers,
    raster?: GPUBuffer,
    // The scene was written straight into the input plane.
    direct = false,
    // Fill the light meter's bins too, where the plan allows it.
    meter = false,
  ) {
    this.metered = Boolean(meter && this.meterStage && this.meterGroup);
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
    if (this.activePyramid && !this.brightExtracted) {
      enc.clearBuffer(this.brightBuf, 0, 4);
    }
    const pass = enc.beginComputePass({ label: 'Telescope PSF', timestampWrites });
    if (!this.layers) this.depositPoints(pass);
    for (const job of this.jobs) {
      if (job.layer !== layer) continue;
      const direct = raster && job.calls[0]?.[0] === 'separate';
      pass.setBindGroup(0, direct ? this.rasterGroup! : job.group, [job.offset]);
      const set = job.pipeSet ?? this.stages;
      for (const [stage, x, y, z] of job.calls) {
        const { stage: metered, n = 0 } = this.meterStage ?? {};
        if (this.metered && job.meterGroup && metered === stage + 'Meter') {
          pass.setPipeline(metered === 'near2Meter' ? this.pipes.splitFor(metered, n, this.packed) : this.pipes.meterFor(metered, n, this.packed));
          pass.setBindGroup(0, job.meterGroup, [job.offset]);
          pass.setBindGroup(1, this.meterGroup!);
          if (stage === 'pinhole') pass.dispatchWorkgroups(Math.ceil(this.width / 16), Math.ceil(this.height / 8));
          else pass.dispatchWorkgroups(stage === 'finish3' ? x / 4 : x, y);
          continue;
        }
        pass.setPipeline(stage === 'down2' || stage === 'up2' || stage === 'near2' || stage === 'near2Meter'
          ? this.pipes.splitFor(stage, this.reach, this.packed) : this.pipes.stageFor(direct ? 'isolateRaster' : stage, set.n, set.packed));
        pass.dispatchWorkgroups(x, y, z);
      }
      if (job.calls[0]?.[0] === 'separate' && layer === this.layers) this.depositPoints(pass);
    }
    pass.end();
    this.brightExtracted = false;
  }
}

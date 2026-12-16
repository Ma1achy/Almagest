import { exposureLimits, meterResponse, shutter } from './observe/exposure';
import type { PreparedScene } from './catalogue-worker';
import { EditCache } from './scene/edit-cache';
import { coneBytes, projectCone } from './light-cone';
import { fieldBytes, fieldTable, localBytes, localTable } from './deep-field';
import fieldTiles from '../shaders/photometric/field-tiles.wgsl?raw';
import { presentationSettings, releaseFor } from '../graph/press';
import { stellarGpuTable } from './scene/stellar-luminosity';
import { resolvedStarFracOf } from './scene/populations';
import { grainPerExposure } from './film/rig';
import { filmCamera } from './film/camera';
import { gasShader } from './physics/gas/shader';
import { USE_GAS_FIELD, USE_GALAXY_POTENTIAL } from './physics/galaxy-model';
import { size as gasSize, columnMips, columnTile } from './physics/gas/turbulence';
import { galaxyScale, displayAreaRatio, renderGrid } from './scene/units';
import { STAR_FIELD_HEADER, starFieldHeader, starPsfSigma } from './scene/star-counts';
import { CATALOGUE_V, EXTINCTION_A0, EXTINCTION_H } from './scene/solar-neighbourhood';
import { BAADE_WINDOW, SUN_POSITION } from './milky-way';
import { configureOutput, wantsExtended, loadDisplayLut, type DisplayGamut, type CanvasOutput } from './gpu/display';
import { Prefetch } from './prefetch';
import { type GpuContext, type Lease, sanitiseSplats } from './gpu/context';
import { RendererOwner } from './renderer-owner';

import { exposureSeed, detectorUniforms, idealCamera } from './observe/detector';
import { trailSigmaPx } from './observe/artefacts';
import { FilmPass } from './film/pass';
import { TelescopePass } from './gpu/telescope';
import type { PointSourceBuffer } from './gpu/scene-buffers';
import {
  TURB_3D_RES,
  DEFAULT_MAX_TILE_PAIRS,
  TARGET_MAX_TILE_PAIRS,
} from './generated/config';
import {
  Word,
  ABI_DIGEST,
  ABI_VERSION,
  RADIATIVE_SPLAT_3D_BYTES,
  TILE_SIZE_PX,
} from './generated/abi';
import { checkPrimitiveCapacity } from './gpu/primitive-capacity';
import { SPILL_RUN_SIZE, summariseTiles } from './gpu/tile-diagnostics';
import rngWgsl from '../rosse-core/rng.wgsl?raw';
import noiseWgsl from '../rosse-core/noise.wgsl?raw';
import autoExposureHistWgsl from '../shaders/photometric/auto-exposure-hist.wgsl?raw';
import bakeTurbulence3dWgsl from '../shaders/photometric/bake-turbulence-3d.wgsl?raw';
import bilateralGodraysWgsl from '../shaders/photometric/bilateral-godrays.wgsl?raw';
import precomputeSplatLightingWgsl from '../shaders/photometric/precompute-splat-lighting.wgsl?raw';
import resolveExtVolumeWgsl from '../shaders/photometric/resolve-ext-volume.wgsl?raw';
import splatExtVolumeWgsl from '../shaders/photometric/splat-ext-volume.wgsl?raw';
import splatLodWgsl from '../shaders/photometric/splat-lod.wgsl?raw';
import { skyAndLensingShaderCode, SKY_AND_LENSING_SOURCES } from './sky-and-lensing-shader';
import { resolveWgslModule } from './gpu/wgsl-modules';
import tileCullCountWgsl from '../shaders/photometric/tile-cull-count.wgsl?raw';
import tilePrefixScatterWgsl from '../shaders/photometric/tile-prefix-scatter.wgsl?raw';
import tileRadiativeRasterWgsl from '../shaders/photometric/tile-radiative-raster.wgsl?raw';
import tileSortWgsl from '../shaders/photometric/tile-sort.wgsl?raw';
import volumetricGodraysWgsl from '../shaders/photometric/volumetric-godrays.wgsl?raw';
import defaultsRaw from './procedural_defaults.json';
import {
  cameraFocalPx,
  cameraViewKey,
  cameraFrame,
  cameraRotationMatrix,
  projectPoint3DToScreen,
  resolveCameraGeometry,

  type CameraGeometryPolicy,
  type CameraState,
} from '../rosse-core/camera';
import {
  AUTO_EXPOSURE_HIST_BINS,
  PHYSICAL_CAMERA_PRESETS,
  computeCameraPixelScaleArcsec,
  resolveCameraPresetForState,
  type PhysicalCameraConfig,
} from './camera-optics';
import {
  EXT_VOL_NX,
  EXT_VOL_NY,
  EXT_VOL_NZ,
  LINEAR_TAPS,
  MAX_LOD_PASSES,
  TILE_ROWS,
  composeDisplayPass,
  createFrameContext,
  displayGraph,
  filmSceneGraph,
  filterGraph,
  fixtureGraph,
  linearGraph,
  lodWarmupGraph,
  type FrameBindings,
  type FrameContext,
  type LinearTapName,
  type LodDispatch,
} from './gpu/frame-graph';
import { compileLensAndSkyUniforms } from './lensing';
import {
  FourArySplatHierarchy,
  type HierarchyStats,
} from './lod-cache';
import type { LodWorkerRequest } from './lod-worker';
import { generateProceduralSplats, type GeneratedSplatBuffers } from './procedural';
import {
  BAND_LUT_TOTAL_VEC4S,
  compileBandLut,
  compileHalphaLineLut,
  displaySupplements,
  SURVEY_PRESETS,
  resolveBandWavelengthsUm,
} from './spectra';
import {
  CameraStarfieldRefiner, starInputs,
  type CameraStarfieldStats,
  type OctreeCellDebugBox,
} from './subsystems/camera-starfield';
import { tierBudgets } from './subsystems/galaxy-field';
import {
  RADIATIVE_SPLAT_3D_FLOATS,
  SPLAT_RESIDUAL_FLOATS,
  TILE_PROJECTED_PRIM_FLOATS,
  type ObsState,
  type ProceduralGalaxyParams,
} from './types';
import {
  VOLUMETRIC_UNIFORM_FLOATS,
  VolumetricLightingCompiler,
} from './volumetric-lighting';

function resolveShaderImports(src: string): string {
  return resolveWgslModule('entry.wgsl', {
    ...SKY_AND_LENSING_SOURCES,
    'entry.wgsl': gasShader(src, USE_GAS_FIELD),
    'tile-sort.wgsl': tileSortWgsl,
    '../../rosse-core/rng.wgsl': rngWgsl,
    '../../rosse-core/noise.wgsl': noiseWgsl,
  });
}

const TILE_ENTRY_BYTES = Uint32Array.BYTES_PER_ELEMENT;
const SPLAT_LIGHT_CACHE_BYTES = 64; // 4 x vec4<f32> per splat
// Four pairs per supplementary layer leave the primary graph's slots intact.
const FILTER_SLOTS = [20, 24];
const TIMESTAMP_QUERY_COUNT = 62;
const TIMESTAMP_FRAME_BYTES = TIMESTAMP_QUERY_COUNT * 8; // 496 B <= 512 B stride
const TIMESTAMP_STRIDE_BYTES = 512; // 256-byte aligned multi-frame resolve stride
const TIMESTAMP_RING_SIZE = 3;

export interface CpuStageTimingsMs {
  hierarchyMs: number;
  starfieldMs: number;
  uniformUploadMs: number;
  lodSpawnCpuMs: number;
  totalMs: number;
}

export interface GpuSubpassTimingsMs {
  lodSpawnMs: number;
  clearMs: number;
  cullCountMs: number;
  extSplatMs: number;
  extResolveMs: number;
  precomputeLightMs?: number;
  prefixMs: number;
  scatterMs: number;
  sortMs: number;
  rasterTilesMs: number;
  filterRasterMs: number;
  filterSceneMs: number;
  filterTelescopeMs: number;
  projectStarsMs?: number;
  budgetStarsMs?: number;
  fieldTilesMs?: number;
  sceneMs: number;
  telescopeMs: number;
  godRayMarchMs: number;
  godRayBilateralMs: number;
  autoExposureMs?: number;
  composeSkyMs: number;
}

export interface GpuPassTimingsMs {
  splatsCullSortMs: number;
  rasterMs: number;
  volumetricsMs: number;
  composeMs: number;
  totalPassesMs: number;
  gpuSpanMs: number;
  subpasses: GpuSubpassTimingsMs;
}

export interface BenchmarkFrameSample {
  frameIndex: number;
  pacedFrameMs: number;
  pipelinedHwFrameMs: number;
  activeSplatCount: number;
  spawnsThisFrame: number;
  dynamicPrimCount: number;
  cpu: CpuStageTimingsMs;
  gpu: GpuPassTimingsMs | null;
}

export interface ContinuityMetrics {
  numFrames: number;
  maxSecondDiffFluxRatio: number;
  p95SecondDiffFluxRatio: number;
  maxPopSpikeRatio: number;
  p95PopSpikeRatio: number;
  maxActiveSplatStepRatio: number;
  meanFluxSeries: number[];
  frameRmseSeries: number[];
}

export interface BenchmarkSequenceResult {
  hasTimestampQuery: boolean;
  hasFloat32Blendable: boolean;
  width: number;
  height: number;
  warmupFrames: number;
  numFrames: number;
  frames: BenchmarkFrameSample[];
  continuity: ContinuityMetrics | null;
}

export function decodeGpuTimestamps(
  u64: BigUint64Array,
  baseWordOffset: number,
  activeMask: number,
): GpuPassTimingsMs {
  const durMs = (slot: number, after = 0n, start = slot): number => {
    if ((activeMask & (1 << slot)) === 0) return 0;
    const begin = u64[baseWordOffset + start * 2] ?? 0n;
    const b = after > begin ? after : begin;
    const e = u64[baseWordOffset + slot * 2 + 1] ?? 0n;
    if (b === 0n || e <= b) return 0;
    const ns = Number(e - b);
    return ns > 0 && ns < 5e9 ? ns * 1e-6 : 0;
  };

  let minBegin = 0n;
  let maxEnd = 0n;
  let beforeScene = 0n;
  for (let s = 0; s < TIMESTAMP_QUERY_COUNT / 2; s++) {
    if ((activeMask & (1 << s)) === 0) continue;
    const b = u64[baseWordOffset + s * 2] ?? 0n;
    const e = u64[baseWordOffset + s * 2 + 1] ?? 0n;
    if (b > 0n && e >= b) {
      if (minBegin === 0n || b < minBegin) minBegin = b;
      if (e > maxEnd) maxEnd = e;
      if (s < 18 && s !== 13 && s !== 16 && e > beforeScene) beforeScene = e;
    }
  }
  const spanNs = maxEnd > minBegin && minBegin > 0n ? Number(maxEnd - minBegin) : 0;
  const gpuSpanMs = spanNs > 0 && spanNs < 5e9 ? spanNs * 1e-6 : 0;

  let lodSpawnMs = 0;
  for (let s = 0; s < MAX_LOD_PASSES; s++) {
    lodSpawnMs += durMs(s);
  }
  const clearMs = durMs(5);
  const cullCountMs = durMs(6);
  const extSplatMs = durMs(7);
  const extResolveMs = durMs(8);
  const precomputeLightMs = durMs(17);
  const prefixMs = durMs(9);
  const scatterMs = durMs(10);
  const sortMs = durMs(11);
  const rasterTilesMs = durMs(12);
  const telescopeMs = durMs(13);
  const godRayMarchMs = durMs(14);
  const godRayBilateralMs = durMs(15);
  const autoExposureMs = durMs(18);
  // Metal can timestamp the full-screen triangle during earlier compute.
  // Bound fragment time by its own dependencies, never a later convolution.
  const end = (slot: number) =>
    activeMask & (1 << slot) ? (u64[baseWordOffset + 2 * slot + 1] ?? 0n) : 0n;
  const fieldTilesMs = durMs(28);
  const projectStarsMs = durMs(29), budgetStarsMs = durMs(30);
  const sceneMs = durMs(19, end(30) || end(28) || beforeScene);
  const composeSkyMs = durMs(16, end(18) || end(13) || end(19) || beforeScene);
  let filterRasterMs = 0;
  let filterSceneMs = 0;
  let filterTelescopeMs = 0;
  for (const slot of FILTER_SLOTS) {
    // Include list reconstruction between clear and the last spill worker.
    filterRasterMs += durMs(slot + 1, 0n, slot);
    filterSceneMs += durMs(slot + 2, end(slot + 1));
    filterTelescopeMs += durMs(slot + 3);
  }

  const splatsCullSortMs = lodSpawnMs + clearMs + cullCountMs + prefixMs + scatterMs + sortMs;
  const rasterMs = rasterTilesMs + filterRasterMs;
  const volumetricsMs = extSplatMs + extResolveMs + precomputeLightMs + godRayMarchMs + godRayBilateralMs;
  const composeMs =
    projectStarsMs + budgetStarsMs + fieldTilesMs + composeSkyMs + autoExposureMs + telescopeMs + sceneMs + filterTelescopeMs + filterSceneMs;
  const totalPassesMs = splatsCullSortMs + rasterMs + volumetricsMs + composeMs;

  return {
    splatsCullSortMs,
    rasterMs,
    volumetricsMs,
    composeMs,
    totalPassesMs,
    gpuSpanMs: gpuSpanMs > 0 ? gpuSpanMs : totalPassesMs,
    subpasses: {
      lodSpawnMs,
      clearMs,
      cullCountMs,
      extSplatMs,
      extResolveMs,
      precomputeLightMs,
      prefixMs,
      scatterMs,
      sortMs,
      rasterTilesMs,
      filterRasterMs,
      filterSceneMs,
      filterTelescopeMs,
      projectStarsMs, budgetStarsMs, fieldTilesMs,
      sceneMs,
      telescopeMs,
      godRayMarchMs,
      godRayBilateralMs,
      autoExposureMs,
      composeSkyMs,
    },
  };
}

export interface FrameTelemetry {
  refiningDust?: boolean;
  backend: 'webgpu' | 'canvas2d-fallback';
  baseSplatCount: number;
  activeSplatCount: number;
  hierarchy: HierarchyStats;
  starfield: CameraStarfieldStats;
  modelRebuilds: number;
  cpuMs: number;
  frameMs: number;
  hasFloat32Blendable: boolean;
  hasTimestampQuery?: boolean;
  cpuStages?: CpuStageTimingsMs;
  gpuPasses?: GpuPassTimingsMs | null;
}

export interface ParityFixtureInput {
  /** Archived scenes supply their manifest header. In-memory transport probes use the live writer. */
  manifest?: {
    splat_abi_version: number;
    splat_stride_bytes: number;
    schema_digest: string;
  };
  splatsBytes: Uint8Array;
  residualsBytes: Uint8Array;
  dustPackedF16Bytes?: Uint8Array;
  dustNx?: number;
  dustNy?: number;
  dustNz?: number;
  dustBoundsXy?: number;
  dustBoundsZ?: number;
  numSplats: number;
  camera: CameraState;
  obs: ObsState;
  /** Opt into the full-scene tiled transport approximations without the observation sky. */
  rasterMode?: 'physical' | 'stellar';
}

/**
 * The raster stage reads tiled transport before extra scattering and sky composition.
 * `emissionNoDust` is the raster with extinction off. `lineHa` is the
 * continuum-subtracted Hα blend (F658N flux density) before attenuation.
 * `tauVColumn` is `tauV` with ray termination off, for column statistics:
 * `tauV` stops accumulating once the clearest channel transmits 1.5e-3
 * (tau_V near 7.7). Each packet's optical depth is still clamped at 18.
 */
export type LinearSceneStage = LinearTapName | 'tauV' | 'tauVColumn' | 'emissionNoDust' | 'lineHa';
const isTauStage = (stage: LinearSceneStage) => stage === 'tauV' || stage === 'tauVColumn';

// Taps derived from the raster by obs and LUT changes, not by new passes.
function linearTapOf(stage: LinearSceneStage): LinearTapName {
  return isTauStage(stage) || stage === 'emissionNoDust' || stage === 'lineHa' ? 'raster' : stage;
}

export class PhotometricGalaxyRenderer extends RendererOwner {
  constructor(canvas: HTMLCanvasElement) {
    super(canvas, RenderResources);
  }
}

export class RenderResources {
  private canvas: HTMLCanvasElement;
  private device: GPUDevice | null = null;
  private context: GPUCanvasContext | null = null;
  private format: GPUTextureFormat = 'bgra8unorm';
  private hasFloat32Blendable = false;
  private hasTimestampQuery = false;
  private tsQuerySet: GPUQuerySet | null = null;
  private tsResolveBuf: GPUBuffer | null = null;
  private tsRingReadBufs: GPUBuffer[] = [];
  private tsRingBusy: boolean[] = [];
  private tsRingIndex = 0;
  lastGpuPassTimings: GpuPassTimingsMs | null = null;
  // Snapshot this promise at submit time. The next RAF may publish its
  // own (often detector-only) timings before the caller reads the result.
  submittedTimings?: Promise<GpuPassTimingsMs | undefined>;

  // Compute & presentation pipelines
  private lodPipe: GPUComputePipeline | null = null;
  private clearTilesPipe: GPUComputePipeline | null = null;
  private cullCountPipe: GPUComputePipeline | null = null;
  private splatExtVolPipe: GPUComputePipeline | null = null;
  private resolveExtVolPipe: GPUComputePipeline | null = null;
  private precomputeLightPipe: GPUComputePipeline | null = null;
  private prefixTilesPipe: GPUComputePipeline | null = null;
  private scatterTilesPipe: GPUComputePipeline | null = null;
  private sortTilesPipe: GPUComputePipeline | null = null;
  private rasterTilesPipe: GPUComputePipeline | null = null;
  private godRayPipe: GPUComputePipeline | null = null;
  private godRayBilateralPipe: GPUComputePipeline | null = null;
  private autoExpClearPipe: GPUComputePipeline | null = null;
  private autoExpHistPipe: GPUComputePipeline | null = null;
  private autoExpAdaptPipe: GPUComputePipeline | null = null;
  private skyDisplayPipe: GPURenderPipeline | null = null;
  private skyLinearPipe: GPURenderPipeline | null = null;
  private skyShaderMod!: GPUShaderModule;
  private encoding: CanvasOutput['encoding'] = 'sdr';
  private outputRequest = '';
  private readonly highRange = globalThis.matchMedia?.('(dynamic-range: high)');
  private displayLuts!: Record<DisplayGamut, GPUBindGroupEntry[]>;
  private gamut: DisplayGamut = 'srgb';

  // 1-shot baked 128^3 3D astrophysical turbulence texture & repeat trilinear sampler (2.0 MiB)
  private turb3dTex: GPUTexture | null = null;
  private turb3dView: GPUTextureView | null = null;
  private gasSampler: GPUSampler | null = null;
  private gasNoise: GPUTexture | null = null;
  private gasColumn: GPUTexture | null = null;
  private turb3dSampler: GPUSampler | null = null;

  // Dual-Cascade 96x96x64 3D Extinction Volume + clamp-to-edge trilinear sampler
  private extAccumBuf: GPUBuffer | null = null;
  private ext3dTex: GPUTexture | null = null;
  private ext3dView: GPUTextureView | null = null;
  private ext3dSampler: GPUSampler | null = null;

  private film?: FilmPass;
  get filmReading() { return this.film?.reading; }
  telescope?: TelescopePass;
  private opticsPipe!: GPURenderPipeline;
  private opticsBg!: GPUBindGroup;
  private opticalCamera!: PhysicalCameraConfig;


  // Half-resolution 3D Crepuscular God-Ray ping-pong textures
  private godRayHalfTexA: GPUTexture | null = null;
  private godRayHalfViewA: GPUTextureView | null = null;
  private godRayHalfTexB: GPUTexture | null = null;
  private godRayHalfViewB: GPUTextureView | null = null;
  private allocatedHalfW = 0;
  private allocatedHalfH = 0;

  // Persistent GPU uniform & LUT buffers
  private obsBuf: GPUBuffer | null = null;
  private fieldTilePipe!: GPUComputePipeline;
  private fieldTileBg!: GPUBindGroup;
  private tileField = false;
  private fieldBuffer!: GPUBuffer;
  private fieldKey = '';
  private localKey = '';
  private workerModelKey = '';
  private coneKey = '';
  private skyExtraBuf: GPUBuffer | null = null;
  private volUniformBuf: GPUBuffer | null = null;
  private camOpticsUniformBuf: GPUBuffer | null = null;
  private autoExpUniformBuf: GPUBuffer | null = null;
  private autoExpHistBuf: GPUBuffer | null = null;
  private autoExpStateBuf: GPUBuffer | null = null;
  private supplements: ReturnType<typeof displaySupplements> = [];
  private bandLutBuf: GPUBuffer | null = null;
  private lodUniformBuf: GPUBuffer | null = null;
  private spawnQueueBuf: GPUBuffer | null = null;

  // Persistent GPU primitive & tile buffers
  private splatsBuf: GPUBuffer | null = null;
  private residualsBuf: GPUBuffer | null = null;
  private lodWeightsBuf: GPUBuffer | null = null;
  private projPrimsBuf: GPUBuffer | null = null;
  private tileBoundsBuf: GPUBuffer | null = null;
  private splatLightCacheBuf: GPUBuffer | null = null;
  private allocatedSplatSlots = 0;
  private residualsDirtyFromFixture = false;
  maxTilePairs = DEFAULT_MAX_TILE_PAIRS;

  private tileCountsBuf: GPUBuffer | null = null;
  private tileOffsetsBuf: GPUBuffer | null = null;
  private spillDispatch: GPUBuffer | null = null;
  private spillPipe: GPUComputePipeline | null = null;
  private spillBg: GPUBindGroup | null = null;
  private tileCursorsBuf: GPUBuffer | null = null;
  private tileEntriesBuf: GPUBuffer | null = null;
  private allocatedTiles = 0;

  private stellarContinuum?: GPUTexture;
  /** Resolved stars of the diffuse population, per pixel (star-population.wgsl). */
  private starFieldBuf: GPUBuffer | null = null;
  private starFieldKey = '';
  private dustResponse?: GPUTexture;
  private starPayments?: GPUTexture;
  private projectedStars?: GPUTexture;
  private projectStarsPipe!: GPUComputePipeline;
  private projectStarsBg!: GPUBindGroup;
  private budgetPipe!: GPUComputePipeline;
  private budgetBg!: GPUBindGroup;
  private starImage?: GPUTexture;
  private fgEmissionBuf: GPUBuffer | null = null;
  private fgTransBuf: GPUBuffer | null = null;
  private allocatedPixels = 0;

  // Cached persistent GPUBindGroups
  private lodPassBgs: (GPUBindGroup | null)[] = [null, null, null, null, null];
  private clearBg: GPUBindGroup | null = null;
  private cullBg: GPUBindGroup | null = null;
  private splatExtVolBg: GPUBindGroup | null = null;
  private resolveExtVolBg: GPUBindGroup | null = null;
  private precomputeLightBg: GPUBindGroup | null = null;
  private prefixBg: GPUBindGroup | null = null;
  private scatterBg: GPUBindGroup | null = null;
  private readonly rowOffsets: GPUBuffer[] = [];
  private sortBg: GPUBindGroup[] | null = null;
  private rasterBg: GPUBindGroup[] | null = null;
  private godRayBg: GPUBindGroup | null = null;
  private godRayBilateralBg: GPUBindGroup | null = null;
  private autoExpClearBg: GPUBindGroup | null = null;
  private autoExpHistBg: GPUBindGroup | null = null;
  private autoExpAdaptBg: GPUBindGroup | null = null;
  private skyDisplayBg: GPUBindGroup | null = null;
  private skyLinearBg: GPUBindGroup | null = null;

  // Reusable zero-allocation CPU uniform scratch buffers
  private readonly obsBytes = new ArrayBuffer(256);
  private readonly obsF32 = new Float32Array(this.obsBytes);
  private readonly obsU32 = new Uint32Array(this.obsBytes);
  private opticalFrame: FrameTelemetry | null = null;
  private readonly camOpticsF32 = new Float32Array(44);
  private readonly autoExpUniF32 = new Float32Array(36);
  private meterKey = "";
  private lastAutoExpEnabled = false;
  private lastAutoExpTimeMs = -1;
  private prevSpotPx: [number, number] | null = null;
  private readonly lodUniBytes = new ArrayBuffer(32);
  private readonly lodUniU32 = new Uint32Array(this.lodUniBytes, 0, 4);
  private readonly lodUniF32 = new Float32Array(this.lodUniBytes, 16, 4);
  private readonly zeroVolUniform = new Float32Array(new ArrayBuffer(VOLUMETRIC_UNIFORM_FLOATS * 4));

  private readonly hierarchy: FourArySplatHierarchy;
  private readonly starfield: CameraStarfieldRefiner;
  private readonly volCompiler = new VolumetricLightingCompiler();
  readonly prefetch?: Prefetch;
  private lastPrefetchTimeMs = -1e9;
  private lodWeightsCpu = new Float32Array(0);
  private dynamicStarsCpu = new Float32Array(0);
  private spawnTasksWords = new Uint32Array(0);
  private sortedTasksScratch: {
    parentGlobalIndex: number;
    childSlotBase: number;
    key32: number;
    childLevel: number;
  }[] = [];

  private readonly history = new EditCache<GeneratedSplatBuffers>(20 << 20);
  private residentStars?: Float32Array;
  private lastModelKey = '';
  private lastParamsEpoch = -1;
  private lastLutKey = '';
  private cachedLut: ReturnType<typeof compileBandLut> | null = null;
  private currentData: GeneratedSplatBuffers | null = null;
  private currentBaseStarCount = 0;
  private currentDynamicCap = 0;
  private modelRebuilds = 0;
  private inFlightGpuFrames = 0;
  // Pass-graph context, reused across frames; its bindings are refreshed before each execution.
  private readonly frameBindings = {} as FrameBindings;
  private readonly frameCtx: FrameContext = createFrameContext(
    this.frameBindings,
    (slot, enabled) => this.tsWritesForSlot(slot, enabled),
    (slot, enabled) => this.renderTsWritesForSlot(slot, enabled),
  );
  private readonly lodDispatches: LodDispatch[] = [];

  /** Bound queued work before acquiring another drawable. */
  isGpuQueueSaturated(): boolean {
    // Coalesce print edits before the next exposure starts. Queuing a
    // second film development behind a pending one delays newer edits.
    return this.inFlightGpuFrames >= (this.film ? 1 : 2);
  }

  /** Wait until all submitted WebGPU command buffers have finished executing. */
  async waitForGpuIdle(): Promise<void> {
    if (this.device) {
      await this.device.queue.onSubmittedWorkDone();
      this.lease!.check();
    }
  }

  /** Resolved-star field of the last raster (star-population.wgsl), decoded. Tests and diagnostics only. */
  async readStarField() {
    const image = this.starImage;
    if (!this.device || !image) return null;
    const {width, height} = image;
    const row = Math.ceil(width * 16 / 256) * 256;
    const buffer = this.device.createBuffer({size: row * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ});
    const enc = this.device.createCommandEncoder();
    enc.copyTextureToBuffer({texture: image}, {buffer, bytesPerRow: row}, [width, height]);
    this.device.queue.submit([enc.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    const words = new Uint32Array(buffer.getMappedRange().slice(0));
    buffer.destroy();
    const half = (h: number) => {
      const e = (h >> 10) & 31, f = h & 1023, v = e === 0 ? f * 2 ** -24 : e === 31 ? Infinity : (1 + f / 1024) * 2 ** (e - 15);
      return h & 0x8000 ? -v : v;
    };
    // Per pixel: N(<m) at the four edges (isolated limit last), that limit, the drawn
    // (confusion) limit, resolved R, G, B (linear).
    const out = new Float32Array(width * height * 9);
    const lin = (h: number) => { const v = half(h); return v < -99 ? 0 : 2 ** v; };
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const at = (y * row) / 4 + x * 4, o = (y * width + x) * 9;
      const w = [0, 1, 2, 3].map(k => words[at + k]!);
      out.set([lin(w[0]! & 0xffff), lin(w[0]! >>> 16), lin(w[1]! & 0xffff), lin(w[1]! >>> 16),
        half(w[2]! & 0xffff), half(w[2]! >>> 16)], o);
      const g = lin(w[3]! & 0xffff);
      out[o + 6] = g * 2 ** ((((w[3]! >>> 16) & 255) - 128) / 32);
      out[o + 7] = g;
      out[o + 8] = g * 2 ** (((w[3]! >>> 24) - 128) / 32);
    }
    return {width, height, data: Array.from(out)};
  }

  /** Snapshot the most recently submitted tile pass only when requested by tests or perf. */
  async readTileDiagnostics() {
    const { device, tileCountsBuf, tileCursorsBuf, tileOffsetsBuf } = this;
    const n = this.frameCtx.numTiles;
    if (!device || !tileCountsBuf || !tileCursorsBuf || !tileOffsetsBuf || !n) {
      throw new Error('Render a WebGPU frame before reading tile diagnostics');
    }
    const staging = device.createBuffer({
      size: n * 16,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    });
    try {
      const enc = device.createCommandEncoder();
      enc.copyBufferToBuffer(tileCountsBuf, 0, staging, 0, n * 8);
      enc.copyBufferToBuffer(tileCursorsBuf, 0, staging, n * 8, n * 4);
      enc.copyBufferToBuffer(tileOffsetsBuf, 0, staging, n * 12, n * 4);
      device.queue.submit([enc.finish()]);
      await this.lease!.map(staging);
      this.lease!.check();
      const data = new Uint32Array(staging.getMappedRange());
      const counts = data.slice(0, 2 * n);
      const written = data.slice(2 * n, 3 * n);
      const offsets = data.slice(3 * n);
      return {
        ...summariseTiles(counts, written, offsets),
        poolWords: this.maxTilePairs,
        counts,
        written,
        offsets,
      };
    } finally {
      staging.destroy();
    }
  }

  static createHierarchy() {
    return new FourArySplatHierarchy({
      maxLevel: defaultsRaw.hierarchy.max_level,
      childPoolCapacity: defaultsRaw.hierarchy.child_pool_capacity,
      hashCapacity: defaultsRaw.hierarchy.hash_table_capacity,
      maxSpawnsPerFrame: defaultsRaw.hierarchy.child_pool_capacity / 4,
      rSplitPx: defaultsRaw.hierarchy.r_split_px,
      rFadePx: defaultsRaw.hierarchy.r_fade_px,
      etaSpread: defaultsRaw.hierarchy.eta_spread,
    });
  }

  // Detector exposure seed of the latest frame. Film may reuse it so a
  // live, moving view draws new grain per exposure like cine film.
  private exposureSeed = 0;
  constructor(canvas: HTMLCanvasElement, hierarchy: FourArySplatHierarchy,
    private readonly owner: GpuContext,
    private readonly catalogue: {key?: string; data?: GeneratedSplatBuffers; detectorFrame: number},
    private readonly lease?: Lease) {
    this.canvas = canvas;
    this.hierarchy = hierarchy;
    this.starfield = new CameraStarfieldRefiner(false, lease?.tier ? 1024 : 4096);
    this.spawnTasksWords = new Uint32Array(Math.max(1024, this.hierarchy.maxSpawnsPerFrame) * 4);
    // The worker has its own URL. Non-default experiment flags must
    // stay on the path which loaded the page's galaxy model.
    if (lease && !lease.tier && USE_GAS_FIELD && !USE_GALAXY_POTENTIAL && typeof Worker !== 'undefined') {
      try {
        this.builder = new Worker(new URL('./catalogue-worker.ts', import.meta.url), {type:'module'});
        this.builder.onmessage = (event: MessageEvent<PreparedScene>) => {
          this.pendingSince = 0;
          this.prepared = event.data;
          const ready = this.editReady;
          this.editReady = undefined;
          ready?.();
        };
        this.builder.onerror = event => { event.preventDefault(); this.stopBuilder(); };
        this.builder.onmessageerror = () => this.stopBuilder();
      } catch { this.stopBuilder(); }
    }
    if (lease && !lease.tier && typeof Worker !== 'undefined') {
      this.prefetch = new Prefetch(msg => this.starfield.ingestPrefetchedCells(msg.modelKey, msg.entries), owner.notice);
    }
  }

  dispose() {
    this.film?.destroy();
    this.previewFilm?.destroy();
    this.stellarContinuum?.destroy();
    this.starImage?.destroy();
    this.projectedStars?.destroy();
    this.dustResponse?.destroy();
    this.starPayments?.destroy();
    this.starFieldBuf?.destroy();
    this.prefetch?.stop();
    this.builder?.terminate();
    try { this.context?.unconfigure(); } catch { /* A reset may already have detached the drawable. */ }
    this.hierarchy.clearCache();
    this.device = null;
  }

  getStructureAnchors(): readonly import('./subsystems/galaxy-field').ClusterNebulaAnchor[] {
    return this.currentData?.structureCtx.anchors ?? [];
  }

  private invalidateBindGroups(): void {
    this.opticalFrame = null;
    this.lodPassBgs = [null, null, null, null, null];
    this.clearBg = null;
    this.cullBg = null;
    this.splatExtVolBg = null;
    this.resolveExtVolBg = null;
    this.precomputeLightBg = null;
    this.prefixBg = null;
    this.scatterBg = null;
    this.sortBg = null;
    this.rasterBg = null;
    this.spillBg = null;
    this.godRayBg = null;
    this.godRayBilateralBg = null;
    this.autoExpClearBg = null;
    this.autoExpHistBg = null;
    this.autoExpAdaptBg = null;
    this.skyDisplayBg = null;
    this.skyLinearBg = null;
  }

  async build(lease: Lease) {
    const [srgb, p3] = await Promise.all([
      loadDisplayLut(lease.device, 'srgb', lease),
      loadDisplayLut(lease.device, 'display-p3', lease),
    ]);
    lease.scope('Graphics initialisation', () => {
      this.displayLuts = {srgb, 'display-p3': p3};
      this.buildResources(lease);
    });
  }

  private buildResources(lease: Lease) {
    const {device, tier} = lease;
    this.device = device;
    this.hasFloat32Blendable = device.features.has('float32-blendable');
    this.hasTimestampQuery = device.features.has('timestamp-query');
    const targetTileBytes = TARGET_MAX_TILE_PAIRS * TILE_ENTRY_BYTES / (4 ** tier);
    const usableBytes = Math.min(
      device.limits.maxStorageBufferBindingSize,
      device.limits.maxBufferSize,
      targetTileBytes,
    );
    // Multiple of 256 so IEEE-754 f32 in obs.tile_cfg.w is 100% bit-exact up to 2^31!
    this.maxTilePairs = Math.max(
      1048576,
      Math.floor(usableBytes / (TILE_ENTRY_BYTES * 256)) * 256,
    );
    const ctx = this.canvas.getContext('webgpu');
    if (!ctx) throw new Error('WebGPU canvas unavailable');
    this.context = ctx;
    this.encoding = 'sdr';
    this.outputRequest = '';
    this.gamut = 'srgb';
    this.format = navigator.gpu.getPreferredCanvasFormat();
    ctx.configure({ device, format: this.format, alphaMode: 'opaque' });

    // 1. Bake seamless periodic 128^3 rgba8unorm 3D turbulence volume once at startup (< 1 ms)
    this.turb3dTex = device.createTexture({
      size: [TURB_3D_RES, TURB_3D_RES, TURB_3D_RES],
      dimension: '3d',
      format: 'rgba8unorm',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.turb3dView = this.turb3dTex.createView({ dimension: '3d' });
    if (USE_GAS_FIELD) {
      const size = [gasSize, gasSize, gasSize] as const;
      const tile = (levels: ReturnType<typeof columnMips>) => {
        const texture = device.createTexture({ size, dimension: '3d', format: 'rgba16float',
          mipLevelCount: levels.length, usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING });
        levels.forEach(({ n, data }, mipLevel) => device.queue.writeTexture({ texture, mipLevel },
          data, { bytesPerRow: n * 8, rowsPerImage: n }, [n,n,n]));
        return texture;
      };
      this.gasNoise = tile(columnMips());
      this.gasColumn = tile(columnTile());
      this.gasSampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear',
        addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' });
    }
    this.turb3dSampler = device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'nearest',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      addressModeW: 'repeat',
    });
    const bakePipe = this.lease!.scope('Pipeline bakePipe', () => device.createComputePipeline({
      layout: 'auto',
      compute: {
        module: device.createShaderModule({ code: bakeTurbulence3dWgsl }),
        entryPoint: 'main',
      },
    }));
    const bakeEnc = device.createCommandEncoder();
    const bakePass = bakeEnc.beginComputePass();
    bakePass.setPipeline(bakePipe);
    bakePass.setBindGroup(
      0,
      device.createBindGroup({
        layout: bakePipe.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: this.turb3dView }],
      }),
    );
    const wg3d = TURB_3D_RES / 4;
    bakePass.dispatchWorkgroups(wg3d, wg3d, wg3d);
    bakePass.end();
    device.queue.submit([bakeEnc.finish()]);

    // 2. Dual-Cascade 96x96x64 3D Extinction Volume (atomic u32 accumulator + rgba16float 3D texture)
    this.extAccumBuf = device.createBuffer({
      size: EXT_VOL_NX * EXT_VOL_NY * EXT_VOL_NZ * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.ext3dTex = device.createTexture({
      size: [EXT_VOL_NX, EXT_VOL_NY, EXT_VOL_NZ],
      dimension: '3d',
      format: 'rgba16float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.ext3dView = this.ext3dTex.createView({ dimension: '3d' });
    this.ext3dSampler = device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'nearest',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
      addressModeW: 'clamp-to-edge',
    });

    this.lodPipe = this.lease!.scope('Pipeline lodPipe', () => device.createComputePipeline({
      layout: 'auto',
      compute: {
        module: device.createShaderModule({ code: resolveShaderImports(splatLodWgsl) }),
        entryPoint: 'main',
      },
    }));

    this.cullCountPipe = this.lease!.scope('Pipeline cullCountPipe', () => device.createComputePipeline({
      layout: 'auto',
      compute: {
        module: device.createShaderModule({ code: resolveShaderImports(tileCullCountWgsl) }),
        entryPoint: 'main',
      },
    }));

    this.splatExtVolPipe = this.lease!.scope('Pipeline splatExtVolPipe', () => device.createComputePipeline({
      layout: 'auto',
      compute: {
        module: device.createShaderModule({ code: resolveShaderImports(splatExtVolumeWgsl) }),
        entryPoint: 'main',
      },
    }));
    this.resolveExtVolPipe = this.lease!.scope('Pipeline resolveExtVolPipe', () => device.createComputePipeline({
      layout: 'auto',
      compute: {
        module: device.createShaderModule({ code: resolveShaderImports(resolveExtVolumeWgsl) }),
        entryPoint: 'main',
      },
    }));
    this.precomputeLightPipe = this.lease!.scope('Pipeline precomputeLightPipe', () => device.createComputePipeline({
      layout: 'auto',
      compute: {
        module: device.createShaderModule({
          code: resolveShaderImports(precomputeSplatLightingWgsl),
        }),
        entryPoint: 'main',
      },
    }));

    const prefixScatterMod = device.createShaderModule({
      code: resolveShaderImports(tilePrefixScatterWgsl),
    });
    this.clearTilesPipe = this.lease!.scope('Pipeline clearTilesPipe', () => device.createComputePipeline({
      layout: 'auto',
      compute: { module: prefixScatterMod, entryPoint: 'clear_tiles' },
    }));
    this.prefixTilesPipe = this.lease!.scope('Pipeline prefixTilesPipe', () => device.createComputePipeline({
      layout: 'auto',
      compute: { module: prefixScatterMod, entryPoint: 'prefix_sum_tiles' },
    }));
    this.scatterTilesPipe = this.lease!.scope('Pipeline scatterTilesPipe', () => device.createComputePipeline({
      layout: 'auto',
      compute: { module: prefixScatterMod, entryPoint: 'scatter_tiles' },
    }));

    const tiles = device.createShaderModule({ code: resolveShaderImports(tileRadiativeRasterWgsl) });
    this.sortTilesPipe = this.lease!.scope('Pipeline sortTilesPipe', () => device.createComputePipeline({
      layout: 'auto',
      compute: { module: tiles, entryPoint: 'sort_tiles',
        constants: this.owner.compactSort ? {RUN_SIZE: SPILL_RUN_SIZE} : undefined },
    }));
    this.rasterTilesPipe = this.lease!.scope('Pipeline rasterTilesPipe', () => device.createComputePipeline({
      layout: 'auto',
      compute: { module: tiles, entryPoint: 'main' },
    }));
    // WebKit (Safari 26-27, macOS and iOS) cannot specialise one shader module with two
    // values of the same override: after sort_tiles takes RUN_SIZE's default, a spill pipeline
    // from the same module fails with "createComputePipeline failed". A separate module avoids it.
    const spillTiles = device.createShaderModule({ code: resolveShaderImports(tileRadiativeRasterWgsl) });
    this.spillPipe = this.lease!.scope('Pipeline spillPipe', () => device.createComputePipeline({
      layout: 'auto',
      compute: { module: spillTiles, entryPoint: 'spill_tiles', constants: { RUN_SIZE: this.owner.compactSort ? SPILL_RUN_SIZE / 2 : SPILL_RUN_SIZE } },
    }));

    this.godRayPipe = this.lease!.scope('Pipeline godRayPipe', () => device.createComputePipeline({
      layout: 'auto',
      compute: {
        module: device.createShaderModule({ code: resolveShaderImports(volumetricGodraysWgsl) }),
        entryPoint: 'main',
      },
    }));
    this.godRayBilateralPipe = this.lease!.scope('Pipeline godRayBilateralPipe', () => device.createComputePipeline({
      layout: 'auto',
      compute: {
        module: device.createShaderModule({ code: bilateralGodraysWgsl }),
        entryPoint: 'main',
      },
    }));

    const autoExpMod = device.createShaderModule({
      code: resolveShaderImports(autoExposureHistWgsl),
    });
    this.autoExpClearPipe = this.lease!.scope('Pipeline autoExpClearPipe', () => device.createComputePipeline({
      layout: 'auto',
      compute: { module: autoExpMod, entryPoint: 'clear_lum_histogram' },
    }));
    this.autoExpHistPipe = this.lease!.scope('Pipeline autoExpHistPipe', () => device.createComputePipeline({
      layout: 'auto',
      compute: { module: autoExpMod, entryPoint: 'build_lum_histogram' },
    }));
    this.autoExpAdaptPipe = this.lease!.scope('Pipeline autoExpAdaptPipe', () => device.createComputePipeline({
      layout: 'auto',
      compute: { module: autoExpMod, entryPoint: 'adapt_auto_exposure' },
    }));

    const skyMod = device.createShaderModule({ code: skyAndLensingShaderCode() });
    this.fieldTilePipe = this.lease!.scope('Pipeline field tiles', () => device.createComputePipeline({
      layout: 'auto',
      compute: { module: device.createShaderModule({code: resolveShaderImports(fieldTiles)}), entryPoint: 'field_tiles' },
    }));
    this.skyShaderMod = skyMod;
    this.projectStarsPipe = device.createComputePipeline({
      layout: 'auto', compute: {module: skyMod, entryPoint: 'project_stars'},
    });
    this.budgetPipe = device.createComputePipeline({
      layout: 'auto', compute: {module: skyMod, entryPoint: 'budget_stars'},
    });
    this.createDisplayPipeline(device);
    this.skyLinearPipe = this.lease!.scope('Pipeline skyLinearPipe', () => device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: skyMod, entryPoint: 'vs_main' },
      fragment: { module: skyMod, entryPoint: 'fs_main', targets: [{ format: 'rgba32float' }] },
    }));

    this.opticsPipe = this.lease!.scope('Pipeline opticsPipe', () => device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: skyMod, entryPoint: 'vs_main' },
      fragment: { module: skyMod, entryPoint: 'fs_display', targets: [{ format: 'rgba32float' }] },
    }));

    this.obsBuf = device.createBuffer({
      size: 256,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.fieldKey = '';
    this.localKey = '';
    this.coneKey = '';
    this.fieldBuffer = device.createBuffer({
      size: fieldBytes + localBytes + coneBytes,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.skyExtraBuf = device.createBuffer({
      size: 144,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.volUniformBuf = device.createBuffer({
      size: VOLUMETRIC_UNIFORM_FLOATS * 4,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.camOpticsUniformBuf = device.createBuffer({
      size: this.camOpticsF32.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.autoExpUniformBuf = device.createBuffer({
      size: this.autoExpUniF32.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.autoExpHistBuf = device.createBuffer({
      size: AUTO_EXPOSURE_HIST_BINS * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
    });
    this.autoExpStateBuf = device.createBuffer({
      size: 32,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    device.queue.writeBuffer(this.autoExpStateBuf, 0, new Float32Array([1.0, 1.0, 0.24, 0.0]));
    this.bandLutBuf = device.createBuffer({
      // Up to three survey terms plus the optional Balmer line.
      size: 4 * BAND_LUT_TOTAL_VEC4S * 16 + 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    this.lodUniformBuf = device.createBuffer({
      size: MAX_LOD_PASSES * 256,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.spawnQueueBuf = device.createBuffer({
      size: Math.max(1024, this.hierarchy.maxSpawnsPerFrame) * 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.spillDispatch = device.createBuffer({
      size: 12,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT,
    });
    this.tileEntriesBuf = device.createBuffer({
      size: this.maxTilePairs * TILE_ENTRY_BYTES,
      usage: GPUBufferUsage.STORAGE,
    });
    if (this.hasTimestampQuery) {
      this.tsQuerySet = device.createQuerySet({
        type: 'timestamp',
        count: TIMESTAMP_QUERY_COUNT,
      });
      this.tsResolveBuf = device.createBuffer({
        size: TIMESTAMP_STRIDE_BYTES,
        usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
      });
      this.tsRingReadBufs = [];
      this.tsRingBusy = [];
      for (let r = 0; r < TIMESTAMP_RING_SIZE; r++) {
        this.tsRingReadBufs.push(
          device.createBuffer({
            size: TIMESTAMP_STRIDE_BYTES,
            usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
          }),
        );
        this.tsRingBusy.push(false);
      }
      this.tsRingIndex = 0;
    }

    this.invalidateBindGroups();
  }

  private ensureSplatBuffers(totalSlots: number): void {
    if (!this.device) return;
    if (this.splatsBuf && this.allocatedSplatSlots >= totalSlots) return;
    const cap = Math.max(totalSlots, 4096);
    checkPrimitiveCapacity(cap, this.device.limits);
    // A single tile can contain every slot. Its two slices are smaller than
    // the projected binding already checked above (8 versus 80 bytes per slot).
    const spillBytes = 2 * cap * TILE_ENTRY_BYTES;
    if (this.tileEntriesBuf!.size < spillBytes) {
      this.tileEntriesBuf!.destroy();
      this.tileEntriesBuf = this.device.createBuffer({
        size: spillBytes,
        usage: GPUBufferUsage.STORAGE,
      });
    }
    this.splatsBuf?.destroy();
    this.residualsBuf?.destroy();
    this.lodWeightsBuf?.destroy();
    this.projPrimsBuf?.destroy();
    this.tileBoundsBuf?.destroy();
    this.splatLightCacheBuf?.destroy();

    this.splatsBuf = this.device.createBuffer({
      size: cap * RADIATIVE_SPLAT_3D_FLOATS * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.residualsBuf = this.device.createBuffer({
      size: cap * SPLAT_RESIDUAL_FLOATS * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.lodWeightsBuf = this.device.createBuffer({
      size: cap * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.projPrimsBuf = this.device.createBuffer({
      size: cap * TILE_PROJECTED_PRIM_FLOATS * 4,
      usage: GPUBufferUsage.STORAGE,
    });
    this.tileBoundsBuf = this.device.createBuffer({
      size: cap * 16,
      usage: GPUBufferUsage.STORAGE,
    });
    this.splatLightCacheBuf = this.device.createBuffer({
      size: cap * SPLAT_LIGHT_CACHE_BYTES,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.lodWeightsCpu = new Float32Array(new ArrayBuffer(cap * 4));
    this.allocatedSplatSlots = cap;
    this.residualsDirtyFromFixture = false;
    this.invalidateBindGroups();
  }

  private ensureViewportBuffers(width: number, height: number): {
    tilesX: number;
    tilesY: number;
    numTiles: number;
    halfW: number;
    halfH: number;
  } {
    const tilesX = Math.max(1, Math.ceil(width / TILE_SIZE_PX));
    const tilesY = Math.max(1, Math.ceil(height / TILE_SIZE_PX));
    const numTiles = tilesX * tilesY;
    const numPixels = width * height;
    const halfW = Math.max(1, Math.ceil(width / 2));
    const halfH = Math.max(1, Math.ceil(height / 2));

    if (this.device) {
      const limits = this.device.limits;
      if (![width, height].every(n => Number.isSafeInteger(n) && n > 0 && n <= limits.maxTextureDimension2D) ||
          Math.ceil(width / 16) * 16 * height * 16 > Math.min(limits.maxStorageBufferBindingSize, limits.maxBufferSize, 128 << 20)) {
        throw new RangeError('Requested image exceeds the graphics buffer budget');
      }
      let changed = false;
      if (this.telescope?.width !== width || this.telescope.height !== height) {
        this.telescope?.destroy();
        // Full precision post-extinction star flux. Integer loads preserve
        // the float bits on devices without float32-filterable.
        this.stellarContinuum?.destroy();
        this.stellarContinuum = this.device.createTexture({
          size: [width, height], format: 'rgba32uint',
          usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
        });
        this.projectedStars?.destroy();
        this.projectedStars = this.device.createTexture({
          size: [8 * Math.ceil(width / 8), 9 * Math.ceil(height / 8)], format: 'rgba32uint',
          usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
        });
        this.dustResponse?.destroy();
        this.dustResponse = this.device.createTexture({
          size: [width, height], format: 'rgba32uint',
          usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
        });
        this.starPayments?.destroy();
        this.starPayments = this.device.createTexture({
          size: [width, height], format: 'rgba32uint',
          usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
        });
        this.starImage?.destroy();
        this.starImage = this.device.createTexture({
          size: [width, height], format: 'rgba32uint',
          usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
        });
        this.starFieldBuf ??= this.device.createBuffer({
          size: STAR_FIELD_HEADER * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
        });
        this.telescope = new TelescopePass(this.device, width, height, this.lease);
        changed = true;
      }
      if (!this.tileCountsBuf || this.allocatedTiles < numTiles) {
        const capTiles = Math.max(numTiles, 1024);
        this.tileCountsBuf?.destroy();
        this.tileOffsetsBuf?.destroy();
        this.tileCursorsBuf?.destroy();

        this.tileCountsBuf = this.device.createBuffer({
          size: capTiles * 8,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
        });
        this.tileOffsetsBuf = this.device.createBuffer({
          size: capTiles * 4,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
        });
        this.tileCursorsBuf = this.device.createBuffer({
          size: capTiles * 4,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
        });
        this.allocatedTiles = capTiles;
        changed = true;
      }

      if (!this.fgEmissionBuf || this.allocatedPixels < numPixels) {
        const capPix = Math.max(numPixels, 65536);
        this.fgEmissionBuf?.destroy();
        this.fgTransBuf?.destroy();
        this.fgEmissionBuf = this.device.createBuffer({
          size: capPix * 16,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
        });
        this.fgTransBuf = this.device.createBuffer({
          size: capPix * 16,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
        });
        this.allocatedPixels = capPix;
        changed = true;
      }

      if (!this.godRayHalfTexA || this.allocatedHalfW !== halfW || this.allocatedHalfH !== halfH) {
        this.godRayHalfTexA?.destroy();
        this.godRayHalfTexB?.destroy();
        this.godRayHalfTexA = this.device.createTexture({
          size: [halfW, halfH, 1],
          format: 'rgba16float',
          usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
        });
        this.godRayHalfViewA = this.godRayHalfTexA.createView();
        this.godRayHalfTexB = this.device.createTexture({
          size: [halfW, halfH, 1],
          format: 'rgba16float',
          usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
        });
        this.godRayHalfViewB = this.godRayHalfTexB.createView();
        this.allocatedHalfW = halfW;
        this.allocatedHalfH = halfH;
        changed = true;
      }

      if (changed) {
        this.invalidateBindGroups();
      }
    }

    return { tilesX, tilesY, numTiles, halfW, halfH };
  }

  private ensureBindGroups(): void {
    const dev = this.device;
    if (!dev || this.rasterBg) return;

    for (let slot = 0; slot < MAX_LOD_PASSES; slot++) {
      this.lodPassBgs[slot] = dev.createBindGroup({
        layout: this.lodPipe!.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.lodUniformBuf!, offset: slot * 256, size: 32 } },
          { binding: 1, resource: { buffer: this.spawnQueueBuf! } },
          { binding: 2, resource: { buffer: this.splatsBuf! } },
        ],
      });
    }

    this.clearBg = dev.createBindGroup({
      layout: this.clearTilesPipe!.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.obsBuf! } },
        { binding: 2, resource: { buffer: this.tileCountsBuf! } },
        { binding: 5, resource: { buffer: this.tileCursorsBuf! } },
      ],
    });

    this.cullBg = dev.createBindGroup({
      layout: this.cullCountPipe!.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.obsBuf! } },
        { binding: 1, resource: { buffer: this.splatsBuf! } },
        { binding: 2, resource: { buffer: this.residualsBuf! } },
        { binding: 3, resource: { buffer: this.bandLutBuf! } },
        { binding: 4, resource: { buffer: this.lodWeightsBuf! } },
        { binding: 5, resource: { buffer: this.projPrimsBuf! } },
        { binding: 6, resource: { buffer: this.tileBoundsBuf! } },
        { binding: 7, resource: { buffer: this.tileCountsBuf! } },
        { binding: 8, resource: { buffer: this.starFieldBuf! } },
      ],
    });

    this.splatExtVolBg = dev.createBindGroup({
      layout: this.splatExtVolPipe!.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.obsBuf! } },
        { binding: 1, resource: { buffer: this.volUniformBuf! } },
        { binding: 2, resource: { buffer: this.splatsBuf! } },
        { binding: 3, resource: { buffer: this.residualsBuf! } },
        { binding: 4, resource: { buffer: this.lodWeightsBuf! } },
        { binding: 5, resource: { buffer: this.extAccumBuf! } },
      ],
    });

    this.resolveExtVolBg = dev.createBindGroup({
      layout: this.resolveExtVolPipe!.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.extAccumBuf! } },
        { binding: 1, resource: this.ext3dView! },
      ],
    });

    this.precomputeLightBg = dev.createBindGroup({
      layout: this.precomputeLightPipe!.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.obsBuf! } },
        { binding: 1, resource: { buffer: this.volUniformBuf! } },
        { binding: 2, resource: { buffer: this.splatsBuf! } },
        { binding: 3, resource: { buffer: this.residualsBuf! } },
        { binding: 4, resource: { buffer: this.lodWeightsBuf! } },
        { binding: 5, resource: { buffer: this.projPrimsBuf! } },
        { binding: 6, resource: { buffer: this.tileBoundsBuf! } },
        { binding: 7, resource: this.ext3dView! },
        { binding: 8, resource: this.ext3dSampler! },
        { binding: 9, resource: { buffer: this.splatLightCacheBuf! } },
      ],
    });

    this.prefixBg = dev.createBindGroup({
      layout: this.prefixTilesPipe!.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.obsBuf! } },
        { binding: 2, resource: { buffer: this.tileCountsBuf! } },
        { binding: 3, resource: { buffer: this.tileOffsetsBuf! } },
        { binding: 4, resource: { buffer: this.spillDispatch! } },
        { binding: 6, resource: { buffer: this.tileEntriesBuf! } },
      ],
    });

    this.scatterBg = dev.createBindGroup({
      layout: this.scatterTilesPipe!.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.obsBuf! } },
        { binding: 1, resource: { buffer: this.tileBoundsBuf! } },
        { binding: 3, resource: { buffer: this.tileOffsetsBuf! } },
        { binding: 5, resource: { buffer: this.tileCursorsBuf! } },
        { binding: 6, resource: { buffer: this.tileEntriesBuf! } },
      ],
    });

    const sortEntries = [
      { binding: 0, resource: { buffer: this.obsBuf! } },
      { binding: 2, resource: { buffer: this.tileOffsetsBuf! } },
      { binding: 3, resource: { buffer: this.tileCursorsBuf! } },
      { binding: 4, resource: { buffer: this.tileEntriesBuf! } },
    ];
    const bounds = { binding: 7, resource: { buffer: this.tileBoundsBuf! } };
    const bands = Math.ceil(this.telescope!.height / (TILE_SIZE_PX * TILE_ROWS));
    while (this.rowOffsets.length < bands) {
      const buffer = dev.createBuffer({size: 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
      dev.queue.writeBuffer(buffer, 0, Uint32Array.of(this.rowOffsets.length * TILE_ROWS));
      this.rowOffsets.push(buffer);
    }
    const bindBands = (pipe: GPUComputePipeline, entries: GPUBindGroupEntry[]) =>
      this.rowOffsets.slice(0, bands).map(buffer => dev.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [...entries, {binding: 12, resource: {buffer}}],
      }));
    this.sortBg = bindBands(this.sortTilesPipe!, [...sortEntries, bounds]);

    const continuum = this.stellarContinuum!.createView();
    const rasterEntries = [
      { binding: 15, resource: { buffer: this.camOpticsUniformBuf! } },
      { binding: 16, resource: { buffer: this.autoExpStateBuf! } },
      { binding: 17, resource: continuum },
      { binding: 20, resource: { buffer: this.starFieldBuf! } },
      { binding: 21, resource: this.starImage!.createView() },
      { binding: 22, resource: this.dustResponse!.createView() },
      ...sortEntries,
      { binding: 1, resource: { buffer: this.projPrimsBuf! } },
      { binding: 5, resource: { buffer: this.fgEmissionBuf! } },
      { binding: 6, resource: { buffer: this.fgTransBuf! } },
      { binding: 8, resource: this.turb3dView! },
      { binding: 9, resource: this.turb3dSampler! },
      { binding: 10, resource: { buffer: this.volUniformBuf! } },
      { binding: 11, resource: { buffer: this.splatLightCacheBuf! } },
      ...(USE_GAS_FIELD ? [
        { binding: 14, resource: this.gasNoise!.createView() },
        { binding: 13, resource: this.gasSampler! },
        { binding: 18, resource: this.gasColumn!.createView() },
      ] : []),
    ];
    this.rasterBg = bindBands(this.rasterTilesPipe!, rasterEntries);
    this.spillBg = dev.createBindGroup({
      layout: this.spillPipe!.getBindGroupLayout(0),
      entries: [...rasterEntries, bounds],
    });

    this.godRayBg = dev.createBindGroup({
      layout: this.godRayPipe!.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.obsBuf! } },
        { binding: 1, resource: { buffer: this.volUniformBuf! } },
        { binding: 2, resource: this.ext3dView! },
        { binding: 3, resource: this.ext3dSampler! },
        { binding: 4, resource: this.turb3dView! },
        { binding: 5, resource: this.turb3dSampler! },
        { binding: 6, resource: this.godRayHalfViewA! },
      ],
    });

    this.godRayBilateralBg = dev.createBindGroup({
      layout: this.godRayBilateralPipe!.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: this.godRayHalfViewA! },
        { binding: 1, resource: this.godRayHalfViewB! },
      ],
    });

    this.autoExpClearBg = dev.createBindGroup({
      layout: this.autoExpClearPipe!.getBindGroupLayout(0),
      entries: [{ binding: 3, resource: { buffer: this.autoExpHistBuf! } }],
    });
    this.autoExpHistBg = dev.createBindGroup({
      layout: this.autoExpHistPipe!.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.obsBuf! } },
        { binding: 1, resource: { buffer: this.autoExpUniformBuf! } },
        { binding: 2, resource: { buffer: this.telescope!.result } },
        { binding: 3, resource: { buffer: this.autoExpHistBuf! } },
      ],
    });
    this.autoExpAdaptBg = dev.createBindGroup({
      layout: this.autoExpAdaptPipe!.getBindGroupLayout(0),
      entries: [
        { binding: 1, resource: { buffer: this.autoExpUniformBuf! } },
        { binding: 3, resource: { buffer: this.autoExpHistBuf! } },
        { binding: 4, resource: { buffer: this.autoExpStateBuf! } },
      ],
    });

    const skyEntries: GPUBindGroupEntry[] = [
      { binding: 4, resource: { buffer: this.fieldBuffer } },
      { binding: 0, resource: { buffer: this.obsBuf! } },
      { binding: 1, resource: { buffer: this.skyExtraBuf! } },
      { binding: 2, resource: { buffer: this.fgEmissionBuf! } },
      { binding: 3, resource: { buffer: this.fgTransBuf! } },
      { binding: 6, resource: this.turb3dView! },
      { binding: 7, resource: this.turb3dSampler! },
      { binding: 8, resource: { buffer: this.volUniformBuf! } },
      { binding: 9, resource: this.godRayHalfViewB! },
      { binding: 12, resource: { buffer: this.telescope!.result } },
      { binding: 14, resource: { buffer: this.autoExpStateBuf! } },
      { binding: 15, resource: { buffer: this.camOpticsUniformBuf! } },
      { binding: 20, resource: { buffer: this.starFieldBuf! } },
      { binding: 21, resource: this.starImage!.createView() },
    ];

    const outputEntries = skyEntries.filter(({ binding }) => [0, 1, 12, 14, 15].includes(binding));
    outputEntries.push({binding: 24, resource: this.dustResponse!.createView()});
    this.opticsBg = dev.createBindGroup({
      layout: this.opticsPipe.getBindGroupLayout(0),
      entries: [...outputEntries, ...this.displayLuts[this.gamut]],
    });
    this.skyDisplayBg = dev.createBindGroup({
      layout: this.skyDisplayPipe!.getBindGroupLayout(0),
      entries: [...outputEntries, ...this.displayLuts[this.gamut]],
    });

    this.fieldTileBg = dev.createBindGroup({
      layout: this.fieldTilePipe.getBindGroupLayout(0),
      entries: [
        ...skyEntries.filter(({binding}) => [0,1,4].includes(binding)),
        {binding: 5, resource: {buffer: this.telescope!.result}},
      ],
    });
    this.projectStarsBg = dev.createBindGroup({
      layout: this.projectStarsPipe.getBindGroupLayout(0),
      entries: [...skyEntries.filter(({binding}) => [0,20,21].includes(binding)),
        {binding: 25, resource: this.projectedStars!.createView()}],
    });
    skyEntries.push({binding: 26, resource: this.projectedStars!.createView()});
    this.budgetBg = dev.createBindGroup({
      layout: this.budgetPipe.getBindGroupLayout(0),
      entries: [...skyEntries.filter(({binding}) => [0,20,21,26].includes(binding)),
        {binding: 22, resource: this.starPayments!.createView()}],
    });
    skyEntries.push({binding: 23, resource: this.starPayments!.createView()});
    this.skyLinearBg = dev.createBindGroup({
      layout: this.skyLinearPipe!.getBindGroupLayout(0),
      entries: [...skyEntries.filter(({ binding }) => binding !== 14 && binding !== 21), { binding: 19, resource: continuum }],
    });
  }

  private writeObsAndLutBuffers(
    params: ProceduralGalaxyParams,
    camera: CameraState,
    obs: ObsState,
    activeSlots: number,
    tilesX: number,
    tilesY: number,
    numTiles: number,
    showCritCaustics = false,
    linearStage: LinearSceneStage = 'scene',
    fixture?: 'physical' | 'stellar' | 'raw',
    allowTiles = false,
  ): void {
    if (!this.device || !this.obsBuf || !this.bandLutBuf || !this.skyExtraBuf || !this.volUniformBuf) {
      return;
    }

    // Offscreen renders also reuse the optical buffers and uniforms.
    this.opticalFrame = null;
    // Legacy transport probes integrate the expectation. Stellar fixtures
    // have no separate bright-star catalogue.
    const resolved = fixture === 'physical' ? 1 :
      fixture === 'stellar' || !this.currentData || !params.intrinsicLum1e6LsunR ? 0 :
        resolvedStarFracOf(params, this.currentData.structureCtx);
    // The frozen PyTorch transport twin uses the original FSPS tables.
    // Physical and stellar observations still use the live continuum.
    const lineOnly = obs.presentMode === 2 && linearStage === 'lineHa';
    const lutKey = `${fixture}:${lineOnly ? 'lineHa' : ''}:${resolved}:${obs.filmDevice ?? ""}:${obs.presentMode}:${obs.surveyPreset}:${obs.bandIds[0]},${obs.bandIds[1]},${obs.bandIds[2]}:${obs.bandWavelengthsUm[0]},${obs.bandWavelengthsUm[1]},${obs.bandWavelengthsUm[2]}:${obs.distanceMpc}:${obs.redshiftZ}:${obs.halphaNarrowbandWeight ?? ''}:${obs.displayGainMult ?? 1}:${obs.luptonQ ?? ''}`;
    if (lutKey !== this.lastLutKey || !this.cachedLut) {
      this.cachedLut = lineOnly ? compileHalphaLineLut(obs) : compileBandLut(obs, fixture === 'raw');
      this.supplements = obs.filmDevice && obs.filmDevice !== 'telescope' ? [] : displaySupplements(obs);
      const physicalTable = stellarGpuTable(this.cachedLut.lut, resolved);
      const tables = [physicalTable, ...this.supplements.map((layer) => layer.lut)];
      if (tables.length > 4) throw new RangeError('Too many simultaneous display filters');
      for (const table of tables) this.owner.sanitise(table);
      tables.forEach((table, i) =>
        this.device!.queue.writeBuffer(this.bandLutBuf!, i * table.byteLength, table),
      );
      this.device.queue.writeBuffer(
        this.bandLutBuf,
        4 * BAND_LUT_TOTAL_VEC4S * 16,
        Float32Array.of(0, 1, 2, 3),
      );
      this.lastLutKey = lutKey;
    }
    const compiledLut = this.cachedLut;
    const rCam = cameraRotationMatrix(camera);
    const focalPx = cameraFocalPx(camera);
    const {origin:refOrig,eye:position,shift} = cameraFrame(camera);
    const scalePx = focalPx/Math.max(shift,1e-6);
    const nearClip = Math.max(camera.nearClip ?? 0.012, 1.5e-4);

    const effCamera = camera;

    const lensSky = compileLensAndSkyUniforms(params, effCamera, obs, showCritCaustics);
    if (obs.observerLocation === 'in_situ') lensSky.extraUniformF32[25] = 0;
    if (obs.presentMode === 1) {
      const bands = resolveBandWavelengthsUm({ ...obs, presentMode: 2 });
      lensSky.extraUniformF32[12] = bands[1];
      lensSky.extraUniformF32.set(bands, 16);
    }
    const fieldIds = obs.surveyPreset === 'custom_lambda' ? [] : obs.bandIds;
    const fieldWaves = Array.from(lensSky.extraUniformF32.slice(16, 19));
    const scale = galaxyScale(params);
    const starsOn = params.enablePopulationStars !== false;
    const starPsf = starPsfSigma(this.telescope?.coreSigmaPx ?? 0);
    const catalogueOn = !!params.solarNeighbourhood && params.enableCameraStars !== false;
    const starKey = `${scale}:${starsOn}:${starPsf}:${catalogueOn}:${!!params.solarNeighbourhood}`;
    if (this.starFieldBuf && this.starFieldKey !== starKey) {
      const header = starFieldHeader(starsOn, scale * 1000, starPsf,
        catalogueOn ? { sun: SUN_POSITION, limitV: CATALOGUE_V, a0: EXTINCTION_A0, heightKpc: EXTINCTION_H } : undefined);
      if (params.solarNeighbourhood) {
        header.set(SUN_POSITION, 84);
        header.set([BAADE_WINDOW.radius, ...BAADE_WINDOW.axis, BAADE_WINDOW.densityRatio], 91);
      }
      this.device.queue.writeBuffer(this.starFieldBuf, 0, header);
      this.starFieldKey = starKey;
    }
    // Distant source colours depend only on the passbands. Local
    // neighbours also depend on the scene scale, redshift and seed.
    const fieldKey = [...fieldIds, ...fieldWaves].join('/');
    if (this.fieldKey !== fieldKey) {
      this.device.queue.writeBuffer(this.fieldBuffer, 0, fieldTable(fieldIds, fieldWaves));
      this.fieldKey = fieldKey;
    }
    const localKey = [params.seed, scale, obs.redshiftZ, fieldKey].join('/');
    if (this.localKey !== localKey) {
      this.device.queue.writeBuffer(this.fieldBuffer, fieldBytes,
        localTable(params.seed, scale, obs.redshiftZ, fieldIds, fieldWaves));
      this.localKey = localKey;
    }
    if (obs.enableDeepField !== false) {
      const eye = position.map(v=>v*scale*.001*(1+obs.redshiftZ));
      const density = Math.min(2.5, Math.max(0,obs.deepFieldDensity ?? .35))/.35;
      const {width,height} = camera;
      const seed = params.seed;
      const key = [width,height,focalPx,...rCam,...eye,density,seed].join('/');
      if (key !== this.coneKey) {
        const projected = projectCone({width,height,focal:focalPx,rotation:rCam,eye,density,seed});
        this.device.queue.writeBuffer(this.fieldBuffer, fieldBytes+localBytes, projected);
        this.coneKey = key;
      }
    }
    // Borrow the result buffer only before the Ideal direct convolution.
    // Survey FFTs can amplify compute/fragment rounding into a detector
    // code change, and multi-filter draws accumulate in this buffer.
    const grid = renderGrid(params, camera, obs);
    this.tileField = allowTiles && obs.presentMode === 1 && !obs.shaderDebugMode &&
      !!PHYSICAL_CAMERA_PRESETS[resolveCameraPresetForState(obs.cameraPreset, obs.viewSurveyMode,
        obs.surveyPreset, undefined, obs.telescopeOptics)].virtualCamera &&
      lensSky.lensCfg0[0]! < .5 && lensSky.skyCfg[0]! > .5 && lensSky.extraUniformF32[13]! > .0001 &&
      grid.pixelScaleArcsec < .35;
    lensSky.extraUniformF32[26] = Number(this.tileField);
    this.device.queue.writeBuffer(this.skyExtraBuf, 0, lensSky.extraUniformF32);

    if (obs.presentMode >= 1 && this.currentData) {
      const volBytes = this.volCompiler.compile(
        params,
        this.currentData.structureCtx,
        effCamera,
        obs,
        compiledLut.lut,
      );
      this.device.queue.writeBuffer(this.volUniformBuf, 0, volBytes);
    } else {
      this.device.queue.writeBuffer(this.volUniformBuf, 0, this.zeroVolUniform);
    }

    const f32 = this.obsF32;
    const u32 = this.obsU32;

    f32[0] = rCam[0] ?? 1; f32[1] = rCam[1] ?? 0; f32[2] = rCam[2] ?? 0; f32[3] = camera.width * 0.5;
    f32[4] = rCam[3] ?? 0; f32[5] = rCam[4] ?? 1; f32[6] = rCam[5] ?? 0; f32[7] = camera.height * 0.5;
    f32[8] = rCam[6] ?? 0; f32[9] = rCam[7] ?? 0; f32[10] = rCam[8] ?? 1; f32[11] = scalePx;

    f32[12] = rCam[0] ?? 1; f32[13] = rCam[3] ?? 0; f32[14] = rCam[6] ?? 0; f32[15] = refOrig[0] ?? 0;
    f32[16] = rCam[1] ?? 0; f32[17] = rCam[4] ?? 1; f32[18] = rCam[7] ?? 0; f32[19] = refOrig[1] ?? 0;
    f32[20] = rCam[2] ?? 0; f32[21] = rCam[5] ?? 0; f32[22] = rCam[8] ?? 1; f32[23] = refOrig[2] ?? 0;

    f32[24] = camera.width; f32[25] = camera.height; f32[26] = shift; f32[27] = 0;
    // Mode zero is the frozen Python parity ABI.
    f32[28] = grid.solidAngleArcsec2;
    f32[29] = obs.presentMode === 0 ? 1 / camera.baseScale256 ** 2 : grid.sourceArea;
    // The display culls by visible surface brightness. Applying its
    // thresholds directly to nMgy/px loses diffuse light on fine grids.
    f32[30] = obs.presentMode === 1 ? displayAreaRatio(params, camera, obs) : 1;
    f32[31] = obs.enableDust ? 1.0 : 0.0;
    f32[32] = tilesX; f32[33] = tilesY; f32[34] = numTiles; f32[35] = this.maxTilePairs;
    f32[36] = compiledLut.kExt[0]; f32[37] = compiledLut.kExt[1]; f32[38] = compiledLut.kExt[2]; f32[39] = obs.provenanceFilter;

    f32.set(lensSky.lensCfg0, 40);
    f32[44] = compiledLut.displayWeightsRgb[0];
    f32[45] = compiledLut.displayWeightsRgb[1];
    f32[46] = compiledLut.displayWeightsRgb[2];
    f32[47] = compiledLut.displayGain;
    f32[48] = Math.hypot(...position); f32[49] = focalPx; f32[50] = nearClip;
    f32[51] = compiledLut.luptonQ;
    f32.set(lensSky.lensCfg1, 52);
    f32.set(lensSky.skyCfg, 56);

    const dbgMode = obs.presentMode === 1 ? (obs.shaderDebugMode ?? 0) : 0;
    u32[60] = activeSlots >>> 0;
    u32[61] = params.seed >>> 0;
    u32[62] = obs.presentMode >>> 0;
    // The last word selects display debug output or the mode-2 readback stage.
    // Bit 8 turns off ray termination in the raster for `tauVColumn`.
    u32[63] = obs.presentMode === 2 ? LINEAR_TAPS[linearTapOf(linearStage)].stageWord |
      (linearStage === 'tauVColumn' ? 0x100 : 0) : dbgMode >>> 0;

    this.owner.sanitise(f32.subarray(0, 60));
    this.device.queue.writeBuffer(this.obsBuf, 0, this.obsBytes);
    this.updateCameraOpticsAndAutoExposure(effCamera, obs, compiledLut.displayGain, params, linearStage === 'calibrated');
  }

  /**
   * Write camera and exposure uniforms.
   */
  private updateCameraOpticsAndAutoExposure(
    camera: CameraState,
    obs: ObsState,
    baseDisplayGain: number,
    params: ProceduralGalaxyParams,
    calibrated: boolean,
  ): void {
    const dev = this.device;
    if (!dev || !this.camOpticsUniformBuf || !this.autoExpUniformBuf) {
      return;
    }

    const presetId = resolveCameraPresetForState(
      obs.cameraPreset,
      obs.viewSurveyMode,
      obs.surveyPreset,
      undefined,
      obs.telescopeOptics,
    );
    const basePreset: PhysicalCameraConfig = PHYSICAL_CAMERA_PRESETS[presetId];
    const limits = exposureLimits(basePreset);
    const program = obs.exposureProgram;
    const survey = !limits.programmable && !!program;
    const manual = program === 'M';
    const effCamCfg: PhysicalCameraConfig = basePreset.virtualCamera
      ? idealCamera(basePreset, obs, renderGrid(params, camera, obs).pixelScaleArcsec) : {
      ...basePreset,
      apertureDiameterM: limits.eye ? Math.max(.002, Math.min(.007,obs.apertureDiameterM ?? .007))
        : survey ? basePreset.apertureDiameterM : obs.apertureDiameterM ?? basePreset.apertureDiameterM,
      focalLengthM: camera.focalLength_mm ? camera.focalLength_mm / 1000 : basePreset.focalLengthM,
      exposureTimeSec: manual ? shutter(basePreset,obs.exposureTimeSec ?? basePreset.exposureTimeSec)
        : obs.exposureTimeSec ?? basePreset.exposureTimeSec,
      stackCount: obs.stackCount ?? basePreset.stackCount,
      gainEPerAdu: manual && basePreset.selectableGain ? obs.gainEPerAdu ?? basePreset.gainEPerAdu : basePreset.gainEPerAdu,
      fullWellElectrons: obs.fullWellElectrons ?? basePreset.fullWellElectrons,
      readNoiseElectrons: obs.readNoiseElectrons ?? basePreset.readNoiseElectrons,
      skyMagArcsec2: obs.skyMagArcsec2 ?? basePreset.skyMagArcsec2,
      enableSaturationBleed: obs.enableSaturationBleed ?? basePreset.enableSaturationBleed,
    };

    this.opticalCamera = effCamCfg;
    // A lens body sets its own f-number range and exposure index.
    const lens = basePreset.lens;
    if (limits.eye) effCamCfg.stackCount = 1;
    if (basePreset.selectableGain && manual) {
      effCamCfg.fullWellElectrons = Math.min(effCamCfg.fullWellElectrons,basePreset.selectableGain.adcMax*effCamCfg.gainEPerAdu);
    }
    const fNumber = effCamCfg.focalLengthM / effCamCfg.apertureDiameterM;

    const spotProj = projectPoint3DToScreen(camera, 0, 0, 0);
    const spotCx = spotProj ? spotProj[0] : camera.width * 0.5;
    const spotCy = spotProj ? spotProj[1] : camera.height * 0.5;
    let mbDx = 0.0;
    let mbDy = 0.0;
    const mbStr = Math.min(Math.max(obs.motionBlurStrength ?? 0.0, 0.0), 1.0);
    if (mbStr > 1e-3 && spotProj && this.prevSpotPx) {
      mbDx = Math.min(Math.max((spotCx - this.prevSpotPx[0]) * 0.5 * mbStr, -24.0), 24.0);
      mbDy = Math.min(Math.max((spotCy - this.prevSpotPx[1]) * 0.5 * mbStr, -24.0), 24.0);
    }
    this.prevSpotPx = [spotCx, spotCy];

    const co = this.camOpticsF32;
    co[0] = effCamCfg.enableRealisticOptics ? 1.0 : 0.0;
    // Hold the significance aperture fixed in diffraction elements.
    co[1] = .19 * 2.4 / effCamCfg.apertureDiameterM;
    co[2] = effCamCfg.enableSaturationBleed && effCamCfg.detectorType === 'ccd' ? 1.0 : 0.0;
    // The saved cinematic_asinh ID predates the fitted display curves.
    const idealLook = presetId === 'ideal_space' && !obs.tonemapMode && this.encoding === 'sdr';
    co[3] = obs.tonemapMode === 'cinematic_asinh' ? 3 : idealLook ? 2 :
      Number(obs.tonemapMode ? obs.tonemapMode === 'filmic_aces' : presetId === 'ideal_space');
    co[36] = Number(this.gamut === 'display-p3');

    co[43] = survey ? 3 : !lens && program === 'Auto' ? 2 : Number(!!program);
    co[42] = manual && !survey ? -1 : Number(survey ? !manual : !!obs.surveyStretch && !program && !obs.autoExposure && !obs.tonemapMode);
    co[40] = fNumber;
    co[41] = effCamCfg.exposureTimeSec;
    co[5] = calibrated ? 1 : 0;
    const bands = resolveBandWavelengthsUm({...obs, presentMode: 2});
    const frame = obs.detectorFrame ?? (obs.freezeDetectorNoise ? this.catalogue.detectorFrame
      : exposureSeed(camera, effCamCfg, bands));
    if (obs.presentMode === 1) this.catalogue.detectorFrame = frame;
    this.exposureSeed = frame;
    detectorUniforms(co, effCamCfg, obs, camera, params, bands, frame);
    co[34] = !program && !co[42] && obs.surveyPreset !== 'custom_lambda' && obs.surveyPreset !== 'custom_bands' &&
      SURVEY_PRESETS[obs.surveyPreset].stretch === 'sdss_rgb' ? 1 : 0;
    // Calibrated surface brightness is independent of exposure and area.
    co[7] = displayAreaRatio(params,camera,obs);
    co[35] = camera.digitalZoom ?? 1;
    const release = obs.presentMode === 1 && presentationSettings(obs);
    co[31] = release ? release.shoulder : 0;
    if (release) {
      const duration = survey ? effCamCfg.exposureTimeSec/releaseFor(obs)!.seconds : 1;
      const gain = duration * (obs.displayGainMult ?? 1) / renderGrid(params,camera,obs).solidAngleArcsec2;
      co.set(release.balance.map(w=>w*gain),28);
      co[6] = release.longCompression;
      co[37] = release.saturation;
      co[38] = release.vis;
      co[39] = release.detail;
    }

    co[8] = mbDx;
    co[9] = mbDy;
    co[10] = trailSigmaPx(effCamCfg) * computeCameraPixelScaleArcsec(effCamCfg)
      / renderGrid(params,camera,obs).pixelScaleArcsec;
    co[11] = this.encoding === 'pq' ? 2 : Number(this.encoding === 'extended');

    co[13] = effCamCfg.detectorType === 'retina' ? 1.0 : 0.0;
    // An explicit scene bleed strength also applies to otherwise clean CCD presets.
    co[14] = effCamCfg.detectorType === 'ccd' ? 1 : 0;
    dev.queue.writeBuffer(this.camOpticsUniformBuf, 0, co);

    const dtSec = this.exposureDelta();
    const aeOn = (!!program || Boolean(obs.autoExposure)) && (obs.presentMode === 1 || calibrated);
    const meterKey = [presetId,program,obs.surveyPreset].join('/');
    const snapFlag = aeOn && (!this.lastAutoExpEnabled || this.meterKey!==meterKey) ? 1 : 0;
    this.meterKey = meterKey;
    this.lastAutoExpEnabled = aeOn;
    const meterIdx =
      obs.meteringMode === 'whole_frame' ? 0.0 : obs.meteringMode === 'spot_galaxy' ? 2.0 : 1.0;
    const tauBase = Math.min(Math.max(obs.adaptationTimeSec ?? 0.85, 0.08), 6.0);

    const ae = this.autoExpUniF32;
    ae[0] = aeOn ? 1.0 : 0.0;
    ae[1] = meterIdx;
    ae[2] = 0.48; // lowPercentile (clips void sky)
    ae[3] = 0.985; // highPercentile (clips individual bright foreground stars -> zero star-entry flicker!)

    ae[4] = dtSec;
    ae[5] = tauBase * 0.65; // tau_brighten -> stop down into bright cores smoothly
    ae[6] = tauBase * 1.15; // tau_darken -> dark-adapt into outer arms smoothly
    // The disc fit already carries the exposure. Allow only modest
    // adaptation as empty sky enters the whole-frame trimmed log mean.
    ae[7] = idealLook ? 0.012 : 0.24;
    ae[8] = idealLook ? 0.94 : 0.20;
    ae[9] = idealLook ? 1.06 : 6.50;
    ae[10] = Math.max(obs.displayGainMult ?? 1.0, 0.05);
    ae[11] = baseDisplayGain * co[7]!;

    ae[12] = spotCx;
    ae[13] = spotCy;
    ae[14] = Math.max(Math.min(camera.width, camera.height) * 0.22, 48.0);
    if (program && aeOn) {
      ae[0] = {Auto:2, P:3, Av:4, Tv:5, M:6}[program];
      // A tracked ACS-length visit. Meter the sky-subtracted subject
      // for Ideal Auto. Keep the sky in the actual photon budget.
      const visit = !lens && program === 'Auto';
      ae[6] = visit ? 1200 : limits.max;
      ae[2] = lens ? lens.fNumberRange[0] : visit ? fNumber : .5*fNumber;
      ae[3] = lens ? lens.fNumberRange[1] : fNumber;
      ae[7] = obs.iso ?? lens?.exposureIndex ?? 100;
      ae[11] = lens ? limits.min : .05;
      ae[8] = fNumber;
      ae[9] = effCamCfg.exposureTimeSec;
      ae[10] = visit ? 0 : co[21]! / co[17]! / renderGrid(params,camera,obs).solidAngleArcsec2;
      ae[14] = Math.sqrt(.03*camera.width*camera.height/Math.PI);
      // Charge per unit surface brightness, in one detector sample.
      const area = renderGrid(params,camera,obs).solidAngleArcsec2;
      ae[16] = co[17]! * area * co[25]! / co[41]!;
      ae[17] = co[21]! / co[41]!;
      ae[18] = co[23]!**2;
      ae[27] = co[27]!;
      // Keep the one-visit XDF calibration at survey sampling.
      ae[23] = program==='Auto' ? lens ? limits.maxStack : area>1 ? 64 : 1 : 1;
      ae[19] = 0;
      ae.set([...lens?.exposureIndexRange ?? [100,102400],0,0,0,0,0,0],28);
    }
    if (survey && aeOn) {
      // 7 and 8 use a fixed detector gain. The last state word holds
      // the number of reads instead of a photographic exposure index.
      ae[0] = manual ? 8 : 7;
      ae[6] = limits.max;
      ae[11] = limits.min;
      ae[3] = limits.eye ? effCamCfg.focalLengthM/.002 : fNumber;
      meterResponse(ae,co,basePreset,obs);
    }
    ae[15] = calibrated ? 1 : snapFlag;
    dev.queue.writeBuffer(this.autoExpUniformBuf, 0, ae);
  }

  private exposureDelta() {
    const nowMs = performance.now();
    const dtSec =
      this.lastAutoExpTimeMs > 0
        ? Math.min(Math.max((nowMs - this.lastAutoExpTimeMs) * 1e-3, 1.0 / 240.0), 4.0)
        : 1.0 / 60.0;
    this.lastAutoExpTimeMs = nowMs;
    return dtSec;
  }

  // Sample rows on demand so a thumbnail never maps a full film frame.
  private previewFilm?: FilmPass;
  private previewFormat?: GPUTextureFormat;
  // An sRGB thumbnail of this view through another film rig. A separate
  // small film pass keeps the viewer's meter state; the next viewer frame
  // restores its own LUT and viewport buffers.
  async renderFilmPreview(params: ProceduralGalaxyParams, camera: CameraState, obs: ObsState) {
    const dev = this.device;
    if (!dev || !obs.filmDevice || obs.filmDevice === 'telescope') throw Error('No film preview');
    const width = Math.max(64, Math.floor(camera.width)), height = Math.max(64, Math.floor(camera.height));
    const row = Math.ceil(width*4/256)*256;
    const texture = dev.createTexture({size:[width,height], format:'rgba8unorm',
      usage:GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC});
    const buffer = dev.createBuffer({size:row*height, usage:GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ});
    const t0 = performance.now();
    let cpuMs = 0;
    try {
      const main = this.film;
      this.film = this.previewFilm;
      this.previewFormat = 'rgba8unorm';
      try {
        const {enc} = this.encodeSingleDisplayFrame(params, {...camera, width, height}, obs, texture.createView(), false, false, false);
        enc.copyTextureToBuffer({texture}, {buffer, bytesPerRow:row}, [width, height]);
        dev.queue.submit([enc.finish()]);
        cpuMs = performance.now() - t0;
      } finally {
        this.previewFilm = this.film;
        this.film = main;
        this.previewFormat = undefined;
      }
      await this.lease!.map(buffer);
      this.lease!.check();
      const src = new Uint8Array(buffer.getMappedRange());
      const pixels = new Uint8ClampedArray(width*height*4);
      for (let y = 0; y < height; y++) pixels.set(src.subarray(y*row, y*row + width*4), y*width*4);
      return {width, height, pixels, cpuMs};
    } finally {
      buffer.destroy();
      texture.destroy();
    }
  }

  async readFilmTap() {
    const f=this.film, dev=this.device;
    if (!f || !dev) throw Error('No film exposure');
    const width=f.width, height=Math.min(144,f.height);
    const row=f.stride*16;
    const buffer=dev.createBuffer({size:height*row,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
    try {
      const encoder=dev.createCommandEncoder();
      for (let y=0;y<height;y++) {
        encoder.copyBufferToBuffer(f.density,Math.floor(y*f.height/height)*row,buffer,y*row,row);
      }
      dev.queue.submit([encoder.finish()]);
      await this.lease!.map(buffer);
      this.lease!.check();
      return {width,height,stride:f.stride,data:new Float32Array(buffer.getMappedRange()).slice()};
    } finally { buffer.destroy(); }
  }

  // Physical modes report [seconds, f-number, cd/m², ISO]. Legacy
  // display-only AE reports [multiplier, target, luminance, initialised].
  async readAutoExposureState(): Promise<[number, number, number, number]> {
    const [t,n,l,iso]=await this.readExposurePlan();
    return [t,n,l,iso];
  }

  async readExposurePlan(): Promise<[number,number,number,number,number]> {
    if (!this.device || !this.autoExpStateBuf) {
      return [1,1,.24,0,1];
    }
    const rb = this.device.createBuffer({
      size: 20,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.autoExpStateBuf, 0, rb, 0, 20);
    this.device.queue.submit([enc.finish()]);
    await this.lease!.map(rb);
    this.lease!.check();
    const f = this.owner.sanitise(new Float32Array(rb.getMappedRange()));
    const out: [number, number, number, number, number] = [f[0] ?? 1, f[1] ?? 1, f[2] ?? 0, f[3] ?? 0, f[4] ?? 1];
    rb.unmap();
    rb.destroy();
    return out;
  }

  private builder?: Worker;
  private speculativeKey?: string;
  prefetchScenario(params: ProceduralGalaxyParams) {
    if (!this.builder || this.pendingSince || this.prepared || navigator.hardwareConcurrency < 4) return;
    const key = JSON.stringify(params);
    if (key === this.lastModelKey || this.history.get(key)) return;
    this.speculativeKey = key;
    this.pendingSince = performance.now();
    try { this.builder.postMessage({key, params, reuseStars: false}); }
    catch { this.stopBuilder(); }
  }

  private editReady?: () => void;
  private pendingSince = 0;
  private prepared?: PreparedScene;

  // One job in flight, no backlog. While it runs the event loop continues
  // to accept edits. Readbacks and explicit renders always run synchronously.
  prepareEdit(params: ProceduralGalaxyParams, epoch: number, moving: boolean, ready?: () => void) {
    if (!this.builder || this.lastParamsEpoch === epoch) return params;
    const key = JSON.stringify(params);
    if (key === this.lastModelKey || this.history.get(key)) {
      if (!this.speculativeKey) this.prepared = undefined;
      // A history hit can submit as soon as the input event finishes,
      // just like a worker reply. The session rechecks the epoch, scrub
      // state and GPU backpressure before drawing. Frame polls omit ready.
      if (ready && key !== this.lastModelKey) queueMicrotask(ready);
      return params;
    }
    // A speculative result must never become a scrub sample. During
    // a miss let the synchronous emitter take priority over prefetch.
    if (this.speculativeKey) {
      if (this.pendingSince) {
        if (this.speculativeKey !== key) return params;
        this.editReady = ready ?? this.editReady;
      } else {
        if (this.speculativeKey !== key) this.prepared = undefined;
        this.speculativeKey = undefined;
      }
    }
    if (this.prepared?.key === key) return params;
    if (this.pendingSince) {
      if (performance.now() - this.pendingSince < 2000) return null;
      this.stopBuilder();
      return params;
    }
    // During a drag or playback, display a completed sample while the
    // next one generates. Once released, accept only the requested scene.
    const sample = moving && this.prepared ? JSON.parse(this.prepared.key) as ProceduralGalaxyParams : undefined;
    if (!sample) this.prepared = undefined;
    this.editReady = ready;
    this.pendingSince = performance.now();
    try {
      const prior = this.currentData?.structureCtx;
      const gasColumn = !!prior?.gas && prior.useDustColumn && prior.wEllip <= .02;
      const reuseStars = !!prior && starInputs(prior.params, gasColumn) === starInputs(params, gasColumn);
      this.builder.postMessage({key, params, reuseStars});
    } catch {
      this.stopBuilder();
      return params;
    }
    return sample ?? null;
  }

  private stopBuilder() {
    this.builder?.terminate();
    this.builder = undefined;
    this.speculativeKey = undefined;
    this.editReady = undefined;
    this.pendingSince = 0;
    this.prepared = undefined;
  }

  private rebuildModelIfNeeded(
    params: ProceduralGalaxyParams,
    paramsEpoch?: number,
  ): void {
    if (
      paramsEpoch !== undefined &&
      paramsEpoch === this.lastParamsEpoch &&
      this.currentData
    ) {
      return;
    }

    const key = JSON.stringify(params);
    if (key === this.lastModelKey && this.currentData) {
      if (paramsEpoch !== undefined) this.lastParamsEpoch = paramsEpoch;
      return;
    }

    // The CPU catalogue survives a reset. GPU residency and LOD weights
    // must still be rebuilt, even on a catalogue hit.
    const prepared = this.prepared?.key === key ? this.prepared : undefined;
    if (!this.speculativeKey || prepared) this.prepared = undefined;
    let data = this.catalogue.key === key ? this.catalogue.data : this.history.get(key);
    if (!data) {
      // The session mutates its controls in place. A retained context
      // must see the parameters which produced its own stars and gas.
      data = prepared?.data ?? generateProceduralSplats(structuredClone(params));
      this.history.put(key, data, data.splats.buffer.byteLength + data.residuals.buffer.byteLength);
    }
    const prior = this.currentData;
    const buffer = this.splatsBuf;
    this.catalogue.key = key;
    this.catalogue.data = data;
    this.currentData = data;
    this.lastModelKey = key;
    this.lastParamsEpoch = paramsEpoch ?? -1;
    this.modelRebuilds++;

    this.volCompiler.setModelAnchors(key, data.structureCtx);
    const { baseStars, baseCount } = this.starfield.setModel(
      key,
      data.structureCtx,
      data.resolvedStarLum1e6LsunR,
      prepared?.stars,
    );
    this.currentBaseStarCount = baseCount;
    const budgets = tierBudgets(params.qualityTier);
    this.currentDynamicCap = baseCount > 0 ? budgets.octreeDynamicCap : 0;
    if (this.dynamicStarsCpu.length < this.currentDynamicCap * RADIATIVE_SPLAT_3D_FLOATS) {
      this.dynamicStarsCpu = new Float32Array(
        new ArrayBuffer(Math.max(1, this.currentDynamicCap) * RADIATIVE_SPLAT_3D_FLOATS * 4),
      );
    }

    if (!this.device) return;
    const macroAndLodSlots = data.count + this.hierarchy.childPoolCapacity;
    const totalSlots = macroAndLodSlots + baseCount + this.currentDynamicCap;
    this.ensureSplatBuffers(totalSlots);

    // Bound the temporary copy made by writeBuffer for a large catalogue.
    sanitiseSplats(data.splats, data.count, this.owner.notice);
    const bytes = data.count * RADIATIVE_SPLAT_3D_BYTES;
    const chunk = 4 << 20;
    for (let offset = 0; offset < bytes; offset += chunk) {
      this.device.queue.writeBuffer(this.splatsBuf!, offset, data.splats.buffer,
        data.splats.byteOffset + offset, Math.min(chunk, bytes - offset));
    }
    // Child slots end immediately before this block. A resized macro
    // pool, fixture upload or replacement buffer invalidates residency.
    const resident = buffer === this.splatsBuf && !this.residualsDirtyFromFixture &&
      prior?.count === data.count && this.residentStars === baseStars;
    this.residentStars = baseStars;
    if (baseCount > 0 && !resident) {
      this.device.queue.writeBuffer(
        this.splatsBuf!,
        macroAndLodSlots * RADIATIVE_SPLAT_3D_FLOATS * 4,
        baseStars.buffer,
        baseStars.byteOffset,
        baseCount * RADIATIVE_SPLAT_3D_FLOATS * 4,
      );
    }
    if (this.residualsDirtyFromFixture) {
      const zeroRes = new Float32Array(new ArrayBuffer(this.allocatedSplatSlots * SPLAT_RESIDUAL_FLOATS * 4));
      this.device.queue.writeBuffer(this.residualsBuf!, 0, zeroRes);
      this.residualsDirtyFromFixture = false;
    }

    this.hierarchy.setBaseScene(
      data.splats,
      data.count,
      params.seed,
      defaultsRaw.hierarchy.brick_size,
    );
  }

  getDebugOctreeBoxes(): readonly OctreeCellDebugBox[] {
    return this.starfield.getDebugOctreeBoxes();
  }

  private tsWritesForSlot(
    slot: number,
    enabled: boolean,
  ): GPUComputePassTimestampWrites | undefined {
    if (!enabled || !this.hasTimestampQuery || !this.tsQuerySet) return undefined;
    return {
      querySet: this.tsQuerySet,
      beginningOfPassWriteIndex: slot * 2,
      endOfPassWriteIndex: slot * 2 + 1,
    };
  }

  private renderTsWritesForSlot(
    slot: number,
    enabled: boolean,
  ): GPURenderPassTimestampWrites | undefined {
    if (!enabled || !this.hasTimestampQuery || !this.tsQuerySet) return undefined;
    return {
      querySet: this.tsQuerySet,
      beginningOfPassWriteIndex: slot * 2,
      endOfPassWriteIndex: slot * 2 + 1,
    };
  }

  /**
   * Refresh the pass-graph context for one execution: bind groups (rebuilt after reallocation),
   * the viewport and the pass switches. Targets and readbacks are cleared; the caller sets the
   * ones its graph writes.
   */
  private prepareFrameContext(
    activeSlots: number,
    tilesX: number,
    tilesY: number,
    numTiles: number,
    halfW: number,
    halfH: number,
    width: number,
    height: number,
    buildExtVolume: boolean,
    enableVolumetrics: boolean,
    enableGodRays: boolean,
    runAutoExposure = false,
    recordTimestamps = false,
  ): FrameContext {
    this.ensureBindGroups();
    this.resolveFrameBindings();
    const ctx = this.frameCtx;
    ctx.tsOn = recordTimestamps && this.hasTimestampQuery && this.tsQuerySet !== null;
    ctx.lodDispatches = this.lodDispatches;
    ctx.activeSlots = activeSlots;
    ctx.tilesX = tilesX;
    ctx.tilesY = tilesY;
    ctx.numTiles = numTiles;
    ctx.halfW = halfW;
    ctx.halfH = halfH;
    ctx.width = width;
    ctx.height = height;
    ctx.buildExtVolume = buildExtVolume;
    ctx.enableVolumetrics = enableVolumetrics;
    ctx.enableGodRays = enableGodRays;
    ctx.runAutoExposure = runAutoExposure;
    ctx.tileField = this.tileField;
    ctx.displayTarget = null;
    ctx.telescope = undefined;
    ctx.linearTarget = null;
    ctx.linearReadback = null;
    ctx.fixtureReadback = null;
    return ctx;
  }

  private resolveFrameBindings(): void {
    const b = this.frameBindings;
    b.lodPipe = this.lodPipe!;
    b.lodPassBgs = this.lodPassBgs;
    b.clearTilesPipe = this.clearTilesPipe!;
    b.clearBg = this.clearBg!;
    b.splatExtVolPipe = this.splatExtVolPipe!;
    b.splatExtVolBg = this.splatExtVolBg!;
    b.resolveExtVolPipe = this.resolveExtVolPipe!;
    b.resolveExtVolBg = this.resolveExtVolBg!;
    b.extAccumBuf = this.extAccumBuf!;
    b.cullCountPipe = this.cullCountPipe!;
    b.cullBg = this.cullBg!;
    b.precomputeLightPipe = this.precomputeLightPipe!;
    b.precomputeLightBg = this.precomputeLightBg!;
    b.prefixTilesPipe = this.prefixTilesPipe!;
    b.prefixBg = this.prefixBg!;
    b.scatterTilesPipe = this.scatterTilesPipe!;
    b.scatterBg = this.scatterBg!;
    b.sortTilesPipe = this.sortTilesPipe!;
    b.sortBg = this.sortBg!;
    b.rasterTilesPipe = this.rasterTilesPipe!;
    b.rasterBg = this.rasterBg!;
    b.spillPipe = this.spillPipe!;
    b.spillBg = this.spillBg!;
    b.spillDispatch = this.spillDispatch!;
    b.godRayPipe = this.godRayPipe!;
    b.godRayBg = this.godRayBg!;
    b.godRayBilateralPipe = this.godRayBilateralPipe!;
    b.godRayBilateralBg = this.godRayBilateralBg!;
    b.autoExpClearPipe = this.autoExpClearPipe!;
    b.autoExpClearBg = this.autoExpClearBg!;
    b.autoExpHistPipe = this.autoExpHistPipe!;
    b.autoExpHistBg = this.autoExpHistBg!;
    b.autoExpAdaptPipe = this.autoExpAdaptPipe!;
    b.autoExpAdaptBg = this.autoExpAdaptBg!;
    b.opticsPipe = this.opticsPipe;
    b.opticsBg = this.opticsBg;
    b.skyDisplayPipe = this.skyDisplayPipe!;
    b.skyDisplayBg = this.skyDisplayBg!;
    b.fieldTilePipe = this.fieldTilePipe;
    b.fieldTileBg = this.fieldTileBg;
    b.projectStarsPipe = this.projectStarsPipe;
    b.projectStarsBg = this.projectStarsBg;
    b.budgetPipe = this.budgetPipe;
    b.budgetBg = this.budgetBg;
    b.skyLinearPipe = this.skyLinearPipe!;
    b.skyLinearBg = this.skyLinearBg!;
    b.fgEmissionBuf = this.fgEmissionBuf!;
  }

  /**
   * CPU half of the LOD spawn: sort the tasks by child level, upload the spawn queue, and write one
   * uniform slot per level run (at most MAX_LOD_PASSES). Fills `lodDispatches` for the
   * `lod-spawn` pass, which encodes one compute pass per entry.
   */
  private stageLodSpawn(
    tasks: readonly { parentGlobalIndex: number; childSlotBase: number; key32: number; childLevel: number }[],
    seed: number,
    macroCount: number,
  ): void {
    const dev = this.device!;
    this.lodDispatches.length = 0;
    if (tasks.length === 0) return;
    this.sortedTasksScratch.length = tasks.length;
    for (let i = 0; i < tasks.length; i++) {
      this.sortedTasksScratch[i] = tasks[i]!;
    }
    this.sortedTasksScratch.sort((a, b) => a.childLevel - b.childLevel);

    if (this.spawnTasksWords.length < this.sortedTasksScratch.length * 4) {
      this.spawnTasksWords = new Uint32Array(this.sortedTasksScratch.length * 4);
    }
    for (let i = 0; i < this.sortedTasksScratch.length; i++) {
      const t = this.sortedTasksScratch[i]!;
      const o = i * 4;
      this.spawnTasksWords[o + 0] = t.parentGlobalIndex >>> 0;
      this.spawnTasksWords[o + 1] = t.childSlotBase >>> 0;
      this.spawnTasksWords[o + 2] = t.key32 >>> 0;
      this.spawnTasksWords[o + 3] = t.childLevel >>> 0;
    }
    dev.queue.writeBuffer(
      this.spawnQueueBuf!,
      0,
      this.spawnTasksWords.buffer,
      0,
      this.sortedTasksScratch.length * 16,
    );

    let startIdx = 0;
    let passSlot = 0;
    while (startIdx < this.sortedTasksScratch.length && passSlot < MAX_LOD_PASSES) {
      const lvl = this.sortedTasksScratch[startIdx]!.childLevel;
      let endIdx = startIdx + 1;
      while (
        endIdx < this.sortedTasksScratch.length &&
        this.sortedTasksScratch[endIdx]!.childLevel === lvl
      ) {
        endIdx++;
      }
      const lvlCount = endIdx - startIdx;
      const uniOffset = passSlot * 256;

      this.lodUniU32[0] = seed >>> 0;
      this.lodUniU32[1] = lvlCount >>> 0;
      this.lodUniU32[2] = macroCount >>> 0;
      this.lodUniU32[3] = this.hierarchy.childPoolCapacity >>> 0;
      this.lodUniF32[0] = this.hierarchy.etaSpread;
      this.lodUniF32[1] = startIdx;
      this.lodUniF32[2] = 0;
      this.lodUniF32[3] = 0;
      dev.queue.writeBuffer(this.lodUniformBuf!, uniOffset, this.lodUniBytes);
      this.lodDispatches.push({ passSlot, workgroups: Math.ceil(lvlCount / 64) });

      startIdx = endIdx;
      passSlot++;
    }
  }

  private filmSceneKey = '';

  private encodeSingleDisplayFrame(
    params: ProceduralGalaxyParams,
    camera: CameraState,
    obs: ObsState,
    targetView: GPUTextureView,
    collectDebug: boolean,
    showCritCaustics: boolean,
    recordTimestamps: boolean,
    points?: PointSourceBuffer,
    reference = false,
  ): {
    enc: GPUCommandEncoder;
    stats: HierarchyStats;
    sfStats: CameraStarfieldStats;
    cpuStages: CpuStageTimingsMs;
    tsMask: number;
    activeSplatCount: number;
  } {
    const dev = this.device!;
    const data = this.currentData!;
    const w = Math.max(64, Math.floor(camera.width));
    const h = Math.max(64, Math.floor(camera.height));
    const { tilesX, tilesY, numTiles, halfW, halfH } = this.ensureViewportBuffers(w, h);
    const film = obs.filmDevice && obs.filmDevice !== 'telescope' && !obs.shaderDebugMode
      ? obs.filmDevice : undefined;
    if (film) {
      camera = filmCamera(camera,film,obs.filmCrop,obs.filmPresentation);
      obs = {...obs, presentMode:1, autoExposure:false, preferHdrDisplay:false,
        cameraPreset:'ideal_space',exposureProgram:undefined,apertureDiameterM:undefined,
        exposureTimeSec:obs.filmSeconds ?? 1/60,
        motionBlurStrength:0, artefactMode:'none', viewSurveyMode:'mode_a'};
    } else if (this.film) {
      this.film.destroy();
      this.film = undefined;
    }
    const geometryPolicy = obs.presentMode === 1 ? 'native' : 'literal';
    const effCam = resolveCameraGeometry(camera, geometryPolicy, data.structureCtx.anchors);

    const tCpu0 = performance.now();
    const macroAndLodSlots = data.count + this.hierarchy.childPoolCapacity;
    const hierRes = this.hierarchy.update(effCam, this.lodWeightsCpu, collectDebug);
    const { tasks, stats } = hierRes;
    const tAfterHier = performance.now();

    const baseStarEnd = macroAndLodSlots + this.currentBaseStarCount;
    if (this.currentBaseStarCount > 0 && !hierRes.weightsUnchanged) {
      this.lodWeightsCpu.fill(1.0, macroAndLodSlots, baseStarEnd);
    }
    const vel = effCam.flyVel;
    const hasLiveVelocity =
      Boolean(vel) &&
      (vel![0] * vel![0] + vel![1] * vel![1] + vel![2] * vel![2] > 1e-8);
    const sfStats = this.starfield.updateDynamicOctree(
      effCam,
      this.dynamicStarsCpu,
      this.lodWeightsCpu,
      baseStarEnd,
      this.currentDynamicCap,
      collectDebug,
      0,
    );
    if (sfStats.dynamicPrimCount > 0 && sfStats.splatsChanged !== false) {
      dev.queue.writeBuffer(
        this.splatsBuf!,
        baseStarEnd * RADIATIVE_SPLAT_3D_FLOATS * 4,
        this.dynamicStarsCpu.buffer,
        0,
        sfStats.dynamicPrimCount * RADIATIVE_SPLAT_3D_FLOATS * 4,
      );
    }
    const tAfterSf = performance.now();

    const activeTotalSlots = baseStarEnd + sfStats.dynamicPrimCount;
    if (!hierRes.weightsUnchanged || !sfStats.weightsUnchanged) {
      dev.queue.writeBuffer(
        this.lodWeightsBuf!,
        0,
        this.lodWeightsCpu.buffer,
        0,
        activeTotalSlots * 4,
      );
    }

    // Prefetch ahead of flight without deferring visible cells.
    if (
      hasLiveVelocity &&
      this.prefetch?.available &&
      tAfterSf - this.lastPrefetchTimeMs >= 32
    ) {
      // Structured cloning the gas tables and anchors is useful only
      // when we actually predict a flight. Worker messages are FIFO.
      if (this.currentData && this.workerModelKey !== this.lastModelKey) {
        this.prefetch.post({ type: 'setContext', modelKey: this.lastModelKey, ctx: this.currentData.structureCtx });
        this.workerModelKey = this.lastModelKey;
      }
      this.lastPrefetchTimeMs = tAfterSf;
      const poses: CameraState[] = [{ ...effCam, flyVel: undefined, goToFlight: null }];
      if (hasLiveVelocity && effCam.flyPos) {
        const [px, py, pz] = effCam.flyPos;
        const [vx, vy, vz] = vel!;
        poses.push(
          {
            ...effCam,
            flyPos: [px + vx * 0.14, py + vy * 0.14, pz + vz * 0.14],
            flyVel: undefined,
            goToFlight: null,
          },
          {
            ...effCam,
            flyPos: [px + vx * 0.34, py + vy * 0.34, pz + vz * 0.34],
            flyVel: undefined,
            goToFlight: null,
          },
        );
      }
      const req: LodWorkerRequest = {
        type: 'prefetch',
        modelKey: this.lastModelKey,
        poses,
        knownKeys: this.starfield.getCachedKeyList(3600),
        maxNewCells: 32,
      };
      this.prefetch.post(req);
    }

    // Development and print controls act on the already exposed scene.
    // Offscreen work invalidates opticalFrame. Check geometry, model,
    // optical settings and actual LOD uploads before reusing that scene.
    const filmKey = film && !this.previewFormat && !reference && !collectDebug && !showCritCaustics
      ? cameraViewKey(effCam) + JSON.stringify([params, {...obs,
        filmDevelopmentMin: undefined, filmTemperatureC: undefined, filmAgeYears: undefined,
        filmStorageC: undefined, filmFrameEdition: undefined, filmSpread: undefined,
        filmDefects: undefined, filmLeak: undefined, filmLeakStyle: undefined,
        filmGrainPerExposure: undefined,
      }]) : '';
    const reuseFilm = filmKey && this.opticalFrame && filmKey === this.filmSceneKey &&
      !tasks.length && hierRes.weightsUnchanged && sfStats.weightsUnchanged && !sfStats.splatsChanged;
    this.filmSceneKey = filmKey;

    this.writeObsAndLutBuffers(
      params,
      effCam,
      obs,
      activeTotalSlots,
      tilesX,
      tilesY,
      numTiles,
      showCritCaustics,
      'scene', undefined, !film && !reference,
    );
    const tAfterUni = performance.now();

    this.ensureBindGroups();
    const enc = dev.createCommandEncoder();
    this.stageLodSpawn(tasks, params.seed, data.count);
    const tAfterLodCpu = performance.now();

    const isDisplay =
      obs.presentMode === 1 &&
      params.subjectMode !== 'star' &&
      params.subjectMode !== 'artefact';
    const dbg = obs.shaderDebugMode ?? 0;
    const extVolWanted =
      obs.enableDust &&
      obs.presentMode >= 1 &&
      params.subjectMode !== 'star' &&
      params.subjectMode !== 'artefact';
    const volWanted =
      isDisplay &&
      (dbg === 0 || dbg === 6) &&
      ((obs.volumetricScattering ?? 1.0) > 1e-3 || (obs.godRayStrength ?? 0.85) > 1e-3);
    const godRaysWanted =
      isDisplay && (dbg === 0 || dbg === 6) && (obs.godRayStrength ?? 0.85) > 1e-3;

    const ctx = this.prepareFrameContext(
      activeTotalSlots,
      tilesX,
      tilesY,
      numTiles,
      halfW,
      halfH,
      w,
      h,
      extVolWanted,
      volWanted,
      godRaysWanted,
      obs.presentMode === 1,
      recordTimestamps,
    );
    ctx.telescope = this.telescope!;
    const supplements = !dbg && !this.opticalCamera.virtualCamera ? this.supplements : [];
    if (!film) ctx.telescope.prepare(
      {
        supplements,
        bypass: !!dbg || obs.presentMode !== 1,
        pixelScaleArcsec: renderGrid(params, effCam, obs).pixelScaleArcsec,
        camera:
          dbg || obs.presentMode !== 1 ? PHYSICAL_CAMERA_PRESETS.ideal_space : this.opticalCamera,
        survey: {
          bandIds: obs.bandIds,
          wavelengthsUm: resolveBandWavelengthsUm({ ...obs, presentMode: 2 }),
        },
      },
      points,
      !dbg && obs.artefactMode === 'ghost',
    );
    ctx.displayTarget = targetView;
    let tsMask = 0;
    if (film) {
      ctx.runAutoExposure = false;
      if (!reuseFilm) tsMask = filmSceneGraph.execute(enc,ctx);
      const format = this.previewFormat ?? this.format;
      if (!this.film || this.film.width !== w || this.film.height !== h || this.film.format !== format) {
        this.film?.destroy();
        this.film = this.lease!.scope('Film camera', () => new FilmPass(dev,w,h,format,this.lease));
      }
      this.film.encode(enc,ctx.telescope.scene,targetView,{
        id: film, stackCount:obs.stackCount ?? 1, p3: this.gamut === 'display-p3' && !this.previewFormat, perPixelFlux:true,
        cdPerUnit:  108864e-9/renderGrid(params,effCam,obs).solidAngleArcsec2,
        skyCd: 108864*10**(-.4*(obs.filmSkyMag ?? 21.8)),
        seconds: obs.filmSeconds ?? 1/60, fNumber: obs.filmAperture ?? 1.8,
        program: obs.filmProgram, index: obs.filmIndex, metering: obs.filmMeter,
        automatic: obs.filmAutomatic ?? true, tracking: obs.filmTracking ?? false,
        temperatureC: obs.filmTemperatureC, developmentMin: obs.filmDevelopmentMin,
        leak: obs.filmLeak, leakStyle: obs.filmLeakStyle, ageYears: obs.filmAgeYears, storageC: obs.filmStorageC, defects: obs.filmDefects, pullSpeed: obs.filmPullSpeed, shield: obs.filmShield, pocket: obs.filmPocket,
        spread: obs.filmSpread, presentation: obs.filmPresentation, frameEdition: obs.filmFrameEdition,
        doseMRPerYear: obs.filmDoseMRPerYear,
        dust: obs.filmDust, hair: obs.filmHair, scratches: obs.filmScratches, lightPiping: obs.filmLightPiping,
        backingFog: obs.filmBackingFog, pressureMarks: obs.filmPressureMarks, frameNumber: obs.filmFrameNumber,
        crop: obs.filmCrop ?? 1, frame: obs.detectorFrame ?? params.seed, exposure: obs.filmExposureIndex ?? (grainPerExposure(film,obs.filmGrainPerExposure) ? this.exposureSeed : 0),
      });
    } else if (supplements.length) {
      // Queue writes happen before submission. Encode the layer selector
      // between draws so each sees its own LUT and the same spawned stars.
      tsMask = lodWarmupGraph.execute(enc, ctx);
      const selectLayer = (index: number) =>
        enc.copyBufferToBuffer(
          this.bandLutBuf!,
          4 * BAND_LUT_TOTAL_VEC4S * 16 + 4 * index,
          this.obsBuf!,
          27 * 4,
          4,
        );
      for (let i = 0; i < supplements.length; i++) {
        selectLayer(i + 1);
        const stationary = this.camOpticsF32[8] === 0 && this.camOpticsF32[9] === 0;
        const base = FILTER_SLOTS[i];
        const timed = ctx.tsOn && base !== undefined;
        filterGraph.execute(enc, {
          ...ctx,
          lodDispatches: [],
          filterLayer: i,
          filterRaster: stationary ? ctx.b.fgEmissionBuf : undefined,
          tsOn: timed,
          timestampWrites: (slot, on) => {
            if (!on || !timed) return undefined;
            if (slot === 5) return ctx.timestampWrites(base, true);
            if (slot === 12) return ctx.timestampWrites(base + 1, true);
            if (slot === 13) return ctx.timestampWrites(base + 3, true);
            return undefined;
          },
          renderTimestampWrites: (_, on) =>
            on && timed ? ctx.renderTimestampWrites(base + 2, true) : undefined,
        });
        if (timed) tsMask |= (stationary ? 0xb : 0xf) << base;
      }
      selectLayer(0);
      tsMask |= displayGraph.execute(enc, { ...ctx, lodDispatches: [] });
    } else tsMask = displayGraph.execute(enc, ctx);

    const cpuStages: CpuStageTimingsMs = {
      hierarchyMs: tAfterHier - tCpu0,
      starfieldMs: tAfterSf - tAfterHier,
      uniformUploadMs: tAfterUni - tAfterSf,
      lodSpawnCpuMs: tAfterLodCpu - tAfterUni,
      totalMs: performance.now() - tCpu0,
    };
    const macroActive = stats.activeL0 + stats.activeL1 + stats.activeL2 + (stats.activeL3 ?? 0);
    return {
      enc,
      stats,
      sfStats,
      cpuStages,
      tsMask,
      activeSplatCount: macroActive + this.currentBaseStarCount + sfStats.dynamicPrimCount,
    };
  }

  private createDisplayPipeline(device: GPUDevice) {
    this.skyDisplayPipe = this.lease!.scope('Pipeline skyDisplayPipe', () => device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: this.skyShaderMod, entryPoint: 'vs_main' },
      fragment: { module: this.skyShaderMod, entryPoint: 'fs_display', targets: [{ format: this.format }] },
    }));
  }

  private configureDisplay(dev: GPUDevice, obs: ObsState) {
    // Configure before acquiring the current texture. Reconfiguration
    // expires any texture already returned for this frame.
    const gamut = obs.presentMode === 1 ? obs.displayGamut ?? 'srgb' : 'srgb';
    const preset = resolveCameraPresetForState(obs.cameraPreset, obs.viewSurveyMode,
      obs.surveyPreset, undefined, obs.telescopeOptics);
    const aces = obs.tonemapMode ? obs.tonemapMode === 'filmic_aces' : preset === 'ideal_space';
    const hdr = !this.owner.forceSdr && wantsExtended(!!this.highRange?.matches,
      obs.presentMode === 1 && !releaseFor(obs) && aces && !!obs.preferHdrDisplay, obs.displayHeadroom);
    const request = `${gamut}-${hdr}`;
    if (this.outputRequest !== request) {
      const output = this.lease!.scope(hdr ? 'HDR canvas' : 'SDR canvas', () =>
        configureOutput(this.context!, dev,
          navigator.gpu.getPreferredCanvasFormat(), gamut, hdr));
      if (hdr && output.encoding === 'sdr') {
        this.owner.forceSdr = true;
        this.owner.downgrade('Extended range unavailable — using SDR.');
      }
      this.outputRequest = request;
      this.gamut = output.gamut;
      this.encoding = output.encoding;
      if (this.format !== output.format) {
        this.format = output.format;
        this.createDisplayPipeline(dev);
      }
      this.invalidateBindGroups();
    }
  }

  private opticalView = '';
  private previewEpoch?: number;

  previewDust(params: ProceduralGalaxyParams, epoch: number, camera: CameraState, obs: ObsState) {
    if (!this.opticalFrame || this.previewEpoch === epoch || this.lastParamsEpoch === epoch ||
        !this.currentData?.structureCtx?.gas || !obs.enableDust || obs.presentMode !== 1 ||
        obs.shaderDebugMode || obs.motionBlurStrength || (obs.filmDevice && obs.filmDevice !== 'telescope') ||
        !this.device || this.opticalView !== cameraViewKey(camera) + JSON.stringify(obs)) return null;
    const old = JSON.parse(this.lastModelKey) as ProceduralGalaxyParams;
    const delta = params.dust / old.dust - 1;
    if (!delta || Math.abs(delta) > .5 || JSON.stringify({...params, dust: old.dust}) !== this.lastModelKey) return null;
    this.previewEpoch = epoch;
    return this.render(params, camera, obs, false, false, false, epoch, undefined, false, this.opticalFrame, delta);
  }

  render(
    params: ProceduralGalaxyParams,
    camera: CameraState,
    obs: ObsState,
    collectDebug = false,
    showCritCaustics = false,
    _interactiveScrub = false,
    paramsEpoch?: number,
    points?: PointSourceBuffer,
    snapshot = false,
    noiseOnly: FrameTelemetry | null = null,
    dustDelta = 0,
  ): FrameTelemetry {
    const t0 = performance.now();
    const w = Math.max(64, Math.floor(camera.width));
    const h = Math.max(64, Math.floor(camera.height));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    if (!dustDelta) this.rebuildModelIfNeeded(params, paramsEpoch);
    const data = this.currentData!;

    if (
      !this.device ||
      !this.context ||
      !this.lodPipe ||
      !this.cullCountPipe ||
      !this.rasterTilesPipe ||
      !this.skyDisplayPipe
    ) {
      this.renderCanvas2DFallback(data, camera, obs);
      const dt = performance.now() - t0;
      return {
        backend: 'canvas2d-fallback',
        baseSplatCount: data.count + this.currentBaseStarCount,
        activeSplatCount: data.count + this.currentBaseStarCount,
        hierarchy: {
          activeL0: data.count,
          activeL1: 0,
          activeL2: 0,
          residentBlocks: 0,
          maxBlocks: this.hierarchy.maxBlocks,
          cacheHits: 0,
          cacheMisses: 0,
          spawnsThisFrame: 0,
          visibleBricks: 0,
          culledBricks: 0,
        },
        starfield: {
          baseStarCount: this.currentBaseStarCount,
          dynamicPrimCount: 0,
          activeOctreeLevels: 0,
          cachedCells: 0,
          cellHits: 0,
          cellMisses: 0,
        },
        modelRebuilds: this.modelRebuilds,
        cpuMs: dt,
        frameMs: dt,
        hasFloat32Blendable: false,
        hasTimestampQuery: false,
      };
    }

    // A scan is already display-referred. Negotiate a standard-range
    // canvas with the common display owner and skip the scene ACES LUT.
    const scan = obs.filmDevice && obs.filmDevice !== 'telescope' && !obs.shaderDebugMode;
    this.configureDisplay(this.device, scan ? {...obs,presentMode:1,preferHdrDisplay:false} : obs);
    let ringSlot = -1;
    if (this.hasTimestampQuery && this.tsQuerySet && this.tsResolveBuf && this.tsRingReadBufs.length > 0) {
      const candidate = this.tsRingIndex % this.tsRingReadBufs.length;
      this.tsRingIndex = (candidate + 1) % this.tsRingReadBufs.length;
      if (!this.tsRingBusy[candidate]) {
        ringSlot = candidate;
      }
    }

    // The session marks metering-only frames. Direct callers may also
    // repeat a settled, frozen exposure under a different camera control
    // mode. Reuse the optical image only for identical physical inputs.
    const view = !points && !snapshot && !collectDebug && !showCritCaustics
      ? cameraViewKey(camera) + JSON.stringify(obs) : '';
    const prior = this.opticalFrame;
    const repeat = prior && !prior.refiningDust && prior.modelRebuilds === this.modelRebuilds &&
      !prior.hierarchy.spawnsThisFrame && !prior.starfield.budgetExhausted && !prior.starfield.fadingIn &&
      obs.freezeDetectorNoise && view && view === this.opticalView;
    const idle = prior && (noiseOnly === prior || repeat) && !scan &&
      !obs.motionBlurStrength && !obs.shaderDebugMode &&
      obs.presentMode === 1 && this.frameCtx.width === w && this.frameCtx.height === h;
    if (dustDelta) this.device.queue.writeBuffer(this.skyExtraBuf!, 33 * 4, Float32Array.of(dustDelta));
    const target = this.context.getCurrentTexture().createView();
    const { enc, stats, sfStats, cpuStages, tsMask, activeSplatCount } = idle
      ? this.encodeDetectorFrame(prior, target, ringSlot >= 0)
      : this.encodeSingleDisplayFrame(
        params,
        camera,
        obs,
        target,
        collectDebug,
        showCritCaustics,
        ringSlot >= 0,
        points,
        snapshot,
      );

    if (ringSlot >= 0 && tsMask !== 0 && this.tsQuerySet && this.tsResolveBuf) {
      const dstBuf = this.tsRingReadBufs[ringSlot]!;
      enc.resolveQuerySet(this.tsQuerySet, 0, TIMESTAMP_QUERY_COUNT, this.tsResolveBuf, 0);
      enc.copyBufferToBuffer(this.tsResolveBuf, 0, dstBuf, 0, TIMESTAMP_FRAME_BYTES);
    }

    this.inFlightGpuFrames++;
    this.device.queue.submit([enc.finish()]);
    if (dustDelta) this.device.queue.writeBuffer(this.skyExtraBuf!, 33 * 4, Float32Array.of(0));
    this.film?.pollMeter();
    const lease = this.lease!;
    const done = this.device.queue.onSubmittedWorkDone();
    this.owner.submitted(done);
    void done.then(() => {
      if (lease.active) this.inFlightGpuFrames = Math.max(0, this.inFlightGpuFrames - 1);
    }, lease.fail);

    this.submittedTimings = undefined;
    if (ringSlot >= 0 && tsMask !== 0) {
      const dstBuf = this.tsRingReadBufs[ringSlot]!;
      const capturedMask = tsMask;
      this.tsRingBusy[ringSlot] = true;
      this.submittedTimings = dstBuf
        .mapAsync(GPUMapMode.READ, 0, TIMESTAMP_FRAME_BYTES)
        .then(() => {
          if (!lease.active) return;
          const u64 = new BigUint64Array(dstBuf.getMappedRange(0, TIMESTAMP_FRAME_BYTES));
          this.lastGpuPassTimings = decodeGpuTimestamps(u64, 0, capturedMask);
          dstBuf.unmap();
          this.tsRingBusy[ringSlot] = false;
          return this.lastGpuPassTimings;
        })
        .catch(() => {
          if (lease.active) lease.mapFailed();
          return undefined;
        });
    }

    const telemetry: FrameTelemetry = {
      backend: 'webgpu',
      baseSplatCount: data.count + this.currentBaseStarCount,
      activeSplatCount,
      hierarchy: stats,
      starfield: sfStats,
      modelRebuilds: this.modelRebuilds,
      cpuMs: cpuStages.totalMs,
      frameMs: performance.now() - t0,
      hasFloat32Blendable: this.hasFloat32Blendable,
      hasTimestampQuery: this.hasTimestampQuery,
      cpuStages,
      gpuPasses: this.lastGpuPassTimings,
    };
    if (dustDelta) telemetry.refiningDust = true;
    else if (!idle) this.opticalView = view;
    this.opticalFrame = telemetry;
    return telemetry;
  }

  private encodeDetectorFrame(previous: FrameTelemetry, target: GPUTextureView, timed: boolean) {
    const start = performance.now();
    const enc = this.device!.createCommandEncoder();
    const ctx = this.frameCtx;
    ctx.displayTarget = target;
    ctx.tsOn = timed;
    // Metering is downstream of optics. The histogram is read-only during
    // adaptation and remains valid until another scene is submitted.
    const dt = this.exposureDelta();
    if (this.lastAutoExpEnabled) {
      this.autoExpUniF32[4] = dt;
      this.autoExpUniF32[15] = 0; // never repeat the first-frame snap
      this.device!.queue.writeBuffer(this.autoExpUniformBuf!, 0, this.autoExpUniF32);
      const pass = enc.beginComputePass({timestampWrites: ctx.timestampWrites(18, timed)});
      pass.setPipeline(ctx.b.autoExpAdaptPipe);
      pass.setBindGroup(0, ctx.b.autoExpAdaptBg);
      pass.dispatchWorkgroups(1);
      pass.end();
    }
    composeDisplayPass.encode(enc, ctx);
    const totalMs = performance.now() - start;
    return {
      enc, stats: previous.hierarchy, sfStats: previous.starfield,
      activeSplatCount: previous.activeSplatCount, tsMask: timed ? (1 << 16) | (this.lastAutoExpEnabled ? 1 << 18 : 0) : 0,
      cpuStages: {hierarchyMs: 0, starfieldMs: 0, uniformUploadMs: totalMs, lodSpawnCpuMs: 0, totalMs},
    };
  }

  /**
   * Deterministic scripted 1080p S1-S6 performance & continuity profiler.
   * Uses an offscreen swapchain-format target (`this.format`) with double-buffered
   * `onSubmittedWorkDone()` frame pacing (at most 2 frames in flight) so macOS headless
   * 60 Hz RAF timers never clamp frame rate, while hardware Metal `timestamp-query`
   * captures exact nanosecond GPU timings per pass on every frame.
   */
  async benchmarkCameraSequence(
    params: ProceduralGalaxyParams,
    cameras: CameraState[],
    obs: ObsState,
    opts?: { warmupFrames?: number; measureContinuity?: boolean },
  ): Promise<BenchmarkSequenceResult> {
    if (
      !this.device ||
      !this.lodPipe ||
      !this.cullCountPipe ||
      !this.rasterTilesPipe ||
      !this.skyDisplayPipe
    ) {
      throw new Error('WebGPU device not initialised for benchmarkCameraSequence');
    }
    if (cameras.length === 0) {
      throw new Error('benchmarkCameraSequence requires at least 1 CameraState');
    }

    const dev = this.device;
    if (cameras.length > Math.min(100000, dev.limits.maxBufferSize / TIMESTAMP_STRIDE_BYTES)) {
      throw new RangeError('Camera sequence exceeds the benchmark readback budget');
    }
    const firstCam = cameras[0]!;
    const w = Math.max(64, Math.floor(firstCam.width));
    const h = Math.max(64, Math.floor(firstCam.height));
    const warmupFrames = Math.max(2, opts?.warmupFrames ?? 8);

    this.rebuildModelIfNeeded(params);
    this.ensureViewportBuffers(w, h);

    const benchTargetTex = dev.createTexture({
      size: [w, h, 1],
      format: this.format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
    const benchTargetView = benchTargetTex.createView();

    // Warm up pipelines, bind groups, and initial LOD hierarchy residency at cameras[0]
    for (let k = 0; k < warmupFrames; k++) {
      if (!this.device) {
        throw new Error(`WebGPU device lost during warmup frame ${k}`);
      }
      const warmCam: CameraState = { ...firstCam, width: w, height: h };
      const { enc } = this.encodeSingleDisplayFrame(
        params,
        warmCam,
        obs,
        benchTargetView,
        false,
        false,
        false,
      );
      dev.queue.submit([enc.finish()]);
      await dev.queue.onSubmittedWorkDone();
      this.lease!.check();
    }

    const numFrames = cameras.length;
    const useTs = this.hasTimestampQuery && this.tsQuerySet !== null && this.tsResolveBuf !== null;
    const benchTsBuf = useTs
      ? dev.createBuffer({
          size: numFrames * TIMESTAMP_STRIDE_BYTES,
          usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
        })
      : null;

    const rawSamples: {
      cpu: CpuStageTimingsMs;
      tsMask: number;
      activeSplatCount: number;
      spawnsThisFrame: number;
      dynamicPrimCount: number;
    }[] = [];
    const completionTimesMs = new Float64Array(numFrames);
    let prevWorkDone: Promise<void> | null = null;
    const tBenchStart = performance.now();

    for (let f = 0; f < numFrames; f++) {
      const camF: CameraState = { ...cameras[f]!, width: w, height: h };
      const { enc, stats, sfStats, cpuStages, tsMask, activeSplatCount } =
        this.encodeSingleDisplayFrame(params, camF, obs, benchTargetView, false, false, useTs);

      if (useTs && benchTsBuf && this.tsQuerySet && this.tsResolveBuf && tsMask !== 0) {
        enc.resolveQuerySet(this.tsQuerySet, 0, TIMESTAMP_QUERY_COUNT, this.tsResolveBuf, 0);
        enc.copyBufferToBuffer(
          this.tsResolveBuf,
          0,
          benchTsBuf,
          f * TIMESTAMP_STRIDE_BYTES,
          TIMESTAMP_FRAME_BYTES,
        );
      }

      dev.queue.submit([enc.finish()]);
      const currWorkDone = dev.queue.onSubmittedWorkDone().catch(this.lease!.fail);
      if (prevWorkDone) {
        await prevWorkDone;
        this.lease!.check();
        completionTimesMs[f - 1] = performance.now();
      }
      prevWorkDone = currWorkDone;

      rawSamples.push({
        cpu: cpuStages,
        tsMask,
        activeSplatCount,
        spawnsThisFrame: stats.spawnsThisFrame,
        dynamicPrimCount: sfStats.dynamicPrimCount,
      });
    }
    if (prevWorkDone) {
      await prevWorkDone;
      this.lease!.check();
      completionTimesMs[numFrames - 1] = performance.now();
    }

    let tsWords: BigUint64Array | null = null;
    if (benchTsBuf) {
      await this.lease!.map(benchTsBuf);
      this.lease!.check();
      tsWords = new BigUint64Array(benchTsBuf.getMappedRange().slice(0));
      benchTsBuf.unmap();
      benchTsBuf.destroy();
    }
    benchTargetTex.destroy();

    const wordsPerStride = TIMESTAMP_STRIDE_BYTES / 8;
    const frames: BenchmarkFrameSample[] = [];
    for (let f = 0; f < numFrames; f++) {
      const s = rawSamples[f]!;
      const pacedFrameMs =
        f === 0
          ? (completionTimesMs[0] ?? tBenchStart) - tBenchStart
          : (completionTimesMs[f] ?? 0) - (completionTimesMs[f - 1] ?? 0);
      const gpu =
        tsWords && s.tsMask !== 0
          ? decodeGpuTimestamps(tsWords, f * wordsPerStride, s.tsMask)
          : null;
      const pipelinedHwFrameMs = gpu
        ? Math.max(s.cpu.totalMs, gpu.gpuSpanMs)
        : pacedFrameMs;
      frames.push({
        frameIndex: f,
        pacedFrameMs,
        pipelinedHwFrameMs,
        activeSplatCount: s.activeSplatCount,
        spawnsThisFrame: s.spawnsThisFrame,
        dynamicPrimCount: s.dynamicPrimCount,
        cpu: s.cpu,
        gpu,
      });
    }

    let continuity: ContinuityMetrics | null = null;
    if (opts?.measureContinuity && numFrames >= 5) {
      const cw = 256;
      const ch = 144;
      const meanFluxSeries: number[] = [];
      const frameRmseSeries: number[] = [];
      let prevFrame: Float32Array | null = null;

      for (let f = 0; f < numFrames; f++) {
        const baseCam = cameras[f]!;
        const cCam: CameraState = {
          ...baseCam,
          width: cw,
          height: ch,
        };
        const lin = await this.renderSceneLinearReadback(params, cCam, obs);
        this.lease!.check();
        let sum = 0;
        for (let i = 0; i < lin.length; i++) {
          sum += lin[i] ?? 0;
        }
        const meanFlux = sum / Math.max(1, lin.length);
        meanFluxSeries.push(meanFlux);

        if (prevFrame) {
          let sqSum = 0;
          for (let i = 0; i < lin.length; i++) {
            const l0 = Math.log1p(Math.max(0, prevFrame[i] ?? 0));
            const l1 = Math.log1p(Math.max(0, lin[i] ?? 0));
            const d = l1 - l0;
            sqSum += d * d;
          }
          frameRmseSeries.push(Math.sqrt(sqSum / Math.max(1, lin.length)));
        }
        prevFrame = lin;
      }

      const secondDiffRatios: number[] = [];
      for (let f = 1; f + 1 < meanFluxSeries.length; f++) {
        const fm1 = meanFluxSeries[f - 1] ?? 0;
        const f0 = meanFluxSeries[f] ?? 0;
        const fp1 = meanFluxSeries[f + 1] ?? 0;
        const denom = Math.max(f0, 0.5 * (fm1 + fp1), 1e-6);
        secondDiffRatios.push(Math.abs(fp1 - 2 * f0 + fm1) / denom);
      }

      const popSpikeRatios: number[] = [];
      for (let i = 0; i < frameRmseSeries.length; i++) {
        const win: number[] = [];
        for (let j = Math.max(0, i - 3); j <= Math.min(frameRmseSeries.length - 1, i + 3); j++) {
          win.push(frameRmseSeries[j] ?? 0);
        }
        win.sort((a, b) => a - b);
        const med = Math.max(win[Math.floor(win.length / 2)] ?? 0, 1e-4);
        popSpikeRatios.push((frameRmseSeries[i] ?? 0) / med);
      }

      let maxActiveSplatStepRatio = 0;
      for (let f = 1; f < frames.length; f++) {
        const a0 = Math.max(frames[f - 1]!.activeSplatCount, 1);
        const a1 = frames[f]!.activeSplatCount;
        const r = Math.abs(a1 - a0) / a0;
        if (r > maxActiveSplatStepRatio) maxActiveSplatStepRatio = r;
      }

      const pct = (arr: number[], q: number): number => {
        if (arr.length === 0) return 0;
        const s = [...arr].sort((a, b) => a - b);
        const idx = Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))));
        return s[idx] ?? 0;
      };

      continuity = {
        numFrames,
        maxSecondDiffFluxRatio: secondDiffRatios.length ? Math.max(...secondDiffRatios) : 0,
        p95SecondDiffFluxRatio: pct(secondDiffRatios, 0.95),
        maxPopSpikeRatio: popSpikeRatios.length ? Math.max(...popSpikeRatios) : 1.0,
        p95PopSpikeRatio: pct(popSpikeRatios, 0.95),
        maxActiveSplatStepRatio,
        meanFluxSeries,
        frameRmseSeries,
      };
    }

    return {
      hasTimestampQuery: useTs,
      hasFloat32Blendable: this.hasFloat32Blendable,
      width: w,
      height: h,
      warmupFrames,
      numFrames,
      frames,
      continuity,
    };
  }

  async renderFixtureLinearReadback(fix: ParityFixtureInput, seed = 7): Promise<Float32Array> {
    const { manifest, numSplats, splatsBytes, residualsBytes } = fix;
    if (manifest !== undefined && (
      manifest.splat_abi_version !== ABI_VERSION ||
      manifest.splat_stride_bytes !== RADIATIVE_SPLAT_3D_BYTES ||
      manifest.schema_digest !== ABI_DIGEST
    )) {
      throw new Error('Incompatible fixture splat ABI, stride or schema digest');
    }
    if (!Number.isSafeInteger(numSplats) || numSplats < 0 ||
        splatsBytes.byteLength !== numSplats * RADIATIVE_SPLAT_3D_BYTES ||
        residualsBytes.byteLength !== numSplats * SPLAT_RESIDUAL_FLOATS * Float32Array.BYTES_PER_ELEMENT) {
      throw new RangeError(`Invalid fixture lengths for ${numSplats} splats: ` +
        `${splatsBytes.byteLength} splat bytes, ${residualsBytes.byteLength} residual bytes`);
    }
    if (fix.rasterMode !== undefined && fix.rasterMode !== 'physical' && fix.rasterMode !== 'stellar') {
      throw new RangeError(`Unsupported fixture raster mode: ${fix.rasterMode}`);
    }
    if (!this.device || !this.cullCountPipe || !this.rasterTilesPipe || !this.skyLinearPipe) {
      throw new Error('WebGPU device not initialised for linear parity readback');
    }
    this.lastModelKey = '';
    this.lastParamsEpoch = -1;
    this.lastLutKey = '';
    const w = Math.floor(fix.camera.width);
    const h = Math.floor(fix.camera.height);
    const { tilesX, tilesY, numTiles, halfW, halfH } = this.ensureViewportBuffers(w, h);
    this.ensureSplatBuffers(fix.numSplats);

    const splatCopy = new Uint8Array(new ArrayBuffer(fix.splatsBytes.byteLength));
    splatCopy.set(fix.splatsBytes);
    sanitiseSplats(new Float32Array(splatCopy.buffer), fix.numSplats, this.owner.notice);
    const resCopy = new Uint8Array(new ArrayBuffer(fix.residualsBytes.byteLength));
    resCopy.set(fix.residualsBytes);

    this.device.queue.writeBuffer(this.splatsBuf!, 0, splatCopy);
    this.device.queue.writeBuffer(this.residualsBuf!, 0, resCopy);
    this.residualsDirtyFromFixture = true;
    const ones = new Float32Array(new ArrayBuffer(fix.numSplats * 4));
    ones.fill(1.0);
    this.device.queue.writeBuffer(this.lodWeightsBuf!, 0, ones);

    // Raw parity fixtures (Mode 0) and physical fixture probes keep their literal input geometry.
    const dummyParams = { seed } as ProceduralGalaxyParams;
    const linearObs: ObsState = {
      ...fix.obs,
      presentMode: fix.rasterMode ? 2 : 0,
      displayPsfSigmaPx: 0,
      enableDeepField: false,
      enableForegroundStars: false,
      cirrusStrength: 0,
      enableLensing: false,
      volumetricScattering: 0,
      godRayStrength: 0,
    };
    this.writeObsAndLutBuffers(
      dummyParams,
      fix.camera,
      linearObs,
      fix.numSplats,
      tilesX,
      tilesY,
      numTiles,
      false,
      'scene',
      fix.rasterMode ?? 'raw',
    );

    const readBytes = w * h * 16;
    const readBuf = this.device.createBuffer({
      size: readBytes,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    });

    const enc = this.device.createCommandEncoder();
    const ctx = this.prepareFrameContext(
      fix.numSplats,
      tilesX,
      tilesY,
      numTiles,
      halfW,
      halfH,
      w,
      h,
      false,
      false,
      false,
      false,
      false,
    );
    ctx.fixtureReadback = { buffer: readBuf, bytes: readBytes };
    fixtureGraph.execute(enc, ctx);
    this.device.queue.submit([enc.finish()]);

    try {
      await this.lease!.map(readBuf);
      this.lease!.check();
      const mapped = new Float32Array(readBuf.getMappedRange());
      const planar = new Float32Array(3 * h * w);
      for (let idx = 0; idx < w * h; idx++) {
        planar[0 * h * w + idx] = mapped[idx * 4 + 0] ?? 0;
        planar[1 * h * w + idx] = mapped[idx * 4 + 1] ?? 0;
        planar[2 * h * w + idx] = mapped[idx * 4 + 2] ?? 0;
      }
      return this.owner.sanitise(planar);
    } finally {
      readBuf.destroy();
    }
  }

  /**
   * Render the full procedural Mode A scene (3D splats + LOD hierarchy + dynamic starfield +
   * volumetric extinction/in-scattering + deep field + lensing)
   * into an offscreen linear rgba32float target. Optics applies the PSF.
   * Calibrated adds detector sampling and sky subtraction in the same
   * nMgy per render pixel so differences can be taken before the stretch.
   */
  async renderSceneLinearReadback(
    params: ProceduralGalaxyParams,
    camera: CameraState,
    obs: ObsState,
    stage: LinearSceneStage = 'scene',
    geometryPolicy: CameraGeometryPolicy = 'literal',
    points?: PointSourceBuffer,
  ): Promise<Float32Array> {
    if (!isTauStage(stage) && stage !== 'emissionNoDust' && stage !== 'lineHa' &&
        stage !== 'scene' && stage !== 'raster' && stage !== 'optics' && stage !== 'calibrated') {
      throw new RangeError(`Unknown linear readback stage: ${stage}`);
    }
    if (
      !this.device ||
      !this.lodPipe ||
      !this.cullCountPipe ||
      !this.rasterTilesPipe ||
      !this.skyLinearPipe
    ) {
      throw new Error('WebGPU device not initialised for full-scene linear readback');
    }

    const w = Math.max(32, Math.floor(camera.width));
    const h = Math.max(32, Math.floor(camera.height));
    const linearSceneObs: ObsState = {
      ...obs,
      presentMode: 2,
      viewSurveyMode: stage === 'calibrated' ? obs.viewSurveyMode : 'mode_a',
      displayPsfSigmaPx: 0.0,
      shaderDebugMode: 0,
      ...(stage === 'emissionNoDust' || stage === 'lineHa' ? { enableDust: false } : {}),
    };

    // Warm-up hierarchy spawns (up to 3 passes) so L0..L2 children are fully resident
    this.rebuildModelIfNeeded(params);
    const data = this.currentData!;
    const camLocal = resolveCameraGeometry({ ...camera, width: w, height: h }, geometryPolicy, data.structureCtx.anchors);
    const { tilesX, tilesY, numTiles, halfW, halfH } = this.ensureViewportBuffers(w, h);
    const macroAndLodSlots = data.count + this.hierarchy.childPoolCapacity;

    let activeTotalSlots = macroAndLodSlots;
    for (let warm = 0; warm < 3; warm++) {
      const { tasks } = this.hierarchy.update(camLocal, this.lodWeightsCpu, false);
      const baseStarEnd = macroAndLodSlots + this.currentBaseStarCount;
      if (this.currentBaseStarCount > 0) {
        this.lodWeightsCpu.fill(1.0, macroAndLodSlots, baseStarEnd);
      }
      const sfStats = this.starfield.updateDynamicOctree(
        camLocal,
        this.dynamicStarsCpu,
        this.lodWeightsCpu,
        baseStarEnd,
        this.currentDynamicCap,
        false,
      );
      if (sfStats.dynamicPrimCount > 0 && sfStats.splatsChanged !== false) {
        this.device.queue.writeBuffer(
          this.splatsBuf!,
          baseStarEnd * RADIATIVE_SPLAT_3D_FLOATS * 4,
          this.dynamicStarsCpu.buffer,
          0,
          sfStats.dynamicPrimCount * RADIATIVE_SPLAT_3D_FLOATS * 4,
        );
      }
      activeTotalSlots = baseStarEnd + sfStats.dynamicPrimCount;
      this.device.queue.writeBuffer(
        this.lodWeightsBuf!,
        0,
        this.lodWeightsCpu.buffer,
        0,
        activeTotalSlots * 4,
      );
      this.ensureBindGroups();

      if (tasks.length === 0) break;

      const encWarm = this.device.createCommandEncoder();
      this.stageLodSpawn(tasks, params.seed, data.count);
      this.resolveFrameBindings();
      const warmCtx = this.frameCtx;
      warmCtx.tsOn = false;
      warmCtx.lodDispatches = this.lodDispatches;
      lodWarmupGraph.execute(encWarm, warmCtx);
      this.device.queue.submit([encWarm.finish()]);
    }

    this.writeObsAndLutBuffers(
      params,
      camLocal,
      linearSceneObs,
      activeTotalSlots,
      tilesX,
      tilesY,
      numTiles,
      false,
      stage,
    );
    this.ensureBindGroups();

    const tap = LINEAR_TAPS[linearTapOf(stage)];
    const needsExtraScattering = tap.extraScattering && (obs.godRayStrength ?? 0.85) > 1e-3;
    const volWanted =
      params.subjectMode !== 'star' &&
      params.subjectMode !== 'artefact' &&
      ((obs.volumetricScattering ?? 1.0) > 1e-3 || needsExtraScattering);
    const godRaysWanted =
      params.subjectMode !== 'star' &&
      params.subjectMode !== 'artefact' &&
      needsExtraScattering;

    const linTex = isTauStage(stage) ? null : this.device.createTexture({
      size: [w, h, 1],
      format: 'rgba32float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
    const bytesPerRow = Math.ceil((w * 16) / 256) * 256;
    const readBuf = this.device.createBuffer({
      size: bytesPerRow * h,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    });

    const extVolWanted =
      linearSceneObs.enableDust &&
      params.subjectMode !== 'star' &&
      params.subjectMode !== 'artefact';
    const enc = this.device.createCommandEncoder();
    const ctx = this.prepareFrameContext(
      activeTotalSlots,
      tilesX,
      tilesY,
      numTiles,
      halfW,
      halfH,
      w,
      h,
      extVolWanted,
      volWanted,
      godRaysWanted,
      false,
    );
    if (stage === 'optics' || stage === 'calibrated') {
      ctx.telescope = this.telescope!;
      ctx.telescope.prepare(
        {
          pixelScaleArcsec: renderGrid(params, camLocal, obs).pixelScaleArcsec,
          camera: this.opticalCamera,
          survey: { bandIds: obs.bandIds, wavelengthsUm: resolveBandWavelengthsUm(linearSceneObs) },
        },
        points,
        obs.artefactMode === 'ghost',
      );
    }
    if (linTex) {
      ctx.linearTarget = linTex;
      ctx.linearReadback = { buffer: readBuf, bytesPerRow };
      ctx.runAutoExposure = !!obs.exposureProgram && stage === 'calibrated';
      linearGraph.execute(enc, ctx);
    } else {
      // The raw raster stores accum_tau_v in w, before scattering and optics.
      ctx.fixtureReadback = { buffer: readBuf, bytes: w * h * 16 };
      fixtureGraph.execute(enc, ctx);
    }
    this.device.queue.submit([enc.finish()]);

    try {
      await this.lease!.map(readBuf);
      this.lease!.check();
      const mapped = new Float32Array(readBuf.getMappedRange());
      const floatsPerRow = linTex ? bytesPerRow / 4 : w * 4;
      const planar = new Float32Array((linTex ? 3 : 1) * h * w);
      for (let y = 0; y < h; y++) {
        const rowBase = y * floatsPerRow;
        for (let x = 0; x < w; x++) {
          const pix = y * w + x;
          const src = rowBase + x * 4;
          if (!linTex) { planar[pix] = mapped[src + 3]!; continue; }
          planar[0 * h * w + pix] = mapped[src + 0] ?? 0;
          planar[1 * h * w + pix] = mapped[src + 1] ?? 0;
          planar[2 * h * w + pix] = mapped[src + 2] ?? 0;
        }
      }
      return this.owner.sanitise(planar);
    } finally {
      readBuf.destroy();
      linTex?.destroy();
    }
  }

  private renderCanvas2DFallback(
    data: GeneratedSplatBuffers,
    camera: CameraState,
    _obs: ObsState,
  ): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#03050a';
    ctx.fillRect(0, 0, camera.width, camera.height);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < data.count; i += 4) {
      const o = i * RADIATIVE_SPLAT_3D_FLOATS;
      const pos = o + Word.pos;
      const projected = projectPoint3DToScreen(camera,data.splats[pos]!,data.splats[pos+1]!,data.splats[pos+2]!);
      if (!projected) continue;
      const [sx,sy,depth] = projected;
      const rad = Math.max(1.5,(data.splats[o+Word.scale] ?? .1)*cameraFocalPx(camera)/depth*.8);
      ctx.fillStyle = 'rgba(210,190,150,0.06)';
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}

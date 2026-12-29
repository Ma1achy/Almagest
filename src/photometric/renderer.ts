import { freeRetired, retire } from './gpu/retired';
import { computePipeline, renderPipeline } from './gpu/pipelines';
import { ClusterFrame, detectionLimit } from './subsystems/cluster-frame';
import { NEAR_CAP, NearGroups, pictureLimit } from './subsystems/near-groups';
import { PopulationWeights } from './scene/stellar-partition';
import { FIELD_CAP, StellarField, projectedFraction } from './scene/stellar-footprint';
import { exposureLimits, meterResponse, shutter } from './observe/exposure';
import type { PreparedScene } from './catalogue-worker';
import { takeTides } from './scene/galaxy-spec';
import { EditCache } from './scene/edit-cache';
import { coneBytes, projectCone } from './light-cone';
import { fieldBytes, fieldTable, localBytes, localTable } from './deep-field';
import fieldTiles from '../shaders/photometric/field-tiles.wgsl?raw';
import sceneTiles from '../shaders/photometric/scene-tiles.wgsl?raw';
import { presentationSettings, releaseFor } from '../graph/press';
import { stellarGpuTable } from './scene/stellar-luminosity';
import { resolvedStarFracOf } from './scene/populations';
import { grainPerExposure } from './film/rig';
import { filmCamera } from './film/camera';
import { gasShader } from './physics/gas/shader';
import { USE_GAS_FIELD, USE_GALAXY_POTENTIAL } from './physics/galaxy-model';
import { tellProgress } from '../progress';
import { heard, spawn } from '../core/spawn';
import { seenObs, galaxyScale, displayAreaRatio, renderGrid } from './scene/units';
import { MAX_SYSTEMS, type VtDebugNode } from './volume/host';
import { subjectOf } from './meter-subject';
import { PC_PER_KM } from '../core/frames';
import { VT_IDENTITY } from './volume/placement';
import { VT_MARCH_WGSL } from './volume/fill';
import { MARCH_WGSL } from './volume/march-wgsl';
import { vtSceneVolume } from './volume/host';
import { configureOutput, wantsExtended, loadDisplayLut, type DisplayGamut, type CanvasOutput } from './gpu/display';
import { Prefetch } from './prefetch';
import { type GpuContext, type Lease, sanitiseSplats } from './gpu/context';
import type { LastPicture } from './gpu/last-picture';
import { RendererOwner } from './renderer-owner';

import { exposureSeed, detectorUniforms, idealCamera } from './observe/detector';
import { trailSigmaPx } from './observe/artefacts';
import { FilmPass, type FilmTimestamps } from './film/pass';
import { DrawnStage } from './drawn/stage';
import { pageAsk, settled } from './drawn/first/page';
import { TelescopePass, warmLater } from './gpu/telescope';
import type { PointSourceBuffer } from './gpu/scene-buffers';
import {
  TURB_3D_RES,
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
import { skyGlow } from './film/night';
import rngWgsl from '../core/rng.wgsl?raw';
import noiseWgsl from '../core/noise.wgsl?raw';
import meterBinsWgsl from '../shaders/photometric/meter-bins.wgsl?raw';
import lightReadingWgsl from '../shaders/photometric/light-reading.wgsl?raw';
import autoExposureHistWgsl from '../shaders/photometric/auto-exposure-hist.wgsl?raw';
import bakeTurbulence3dWgsl from '../shaders/photometric/bake-turbulence-3d.wgsl?raw';
import dustKnotsWgsl from '../shaders/photometric/dust-knots.wgsl?raw';
import dustVolumeCommonWgsl from '../shaders/photometric/dust-volume-common.wgsl?raw';
import dustVolumeJitterWgsl from '../shaders/photometric/dust-volume-jitter.wgsl?raw';
import dustVolumeIntegrateWgsl from '../shaders/photometric/dust-volume-integrate.wgsl?raw';
import stellarFieldWgsl from '../shaders/photometric/stellar-field.wgsl?raw';
import stellarSpectraWgsl from '../shaders/photometric/stellar-spectra.wgsl?raw';
import stellarSourceWgsl from '../shaders/photometric/stellar-source.wgsl?raw';
import dustReadsWgsl from '../shaders/photometric/dust-reads.wgsl?raw';
import dustVolumeSpatialWgsl from '../shaders/photometric/dust-volume-spatial.wgsl?raw';
import dustClosureWgsl from '../shaders/photometric/dust-closure.wgsl?raw';
import dustClosureMarchWgsl from '../shaders/photometric/dust-closure-march.wgsl?raw';
import dustLayersRaysWgsl from '../shaders/photometric/dust-layers-rays.wgsl?raw';
import dustLayersWgsl from '../shaders/photometric/dust-layers.wgsl?raw';
import dustLayersMarchWgsl from '../shaders/photometric/dust-layers-march.wgsl?raw';
import dustShellsWgsl from '../shaders/photometric/dust-shells.wgsl?raw';
import dustClosureReadWgsl from '../shaders/photometric/dust-closure-read.wgsl?raw';
import { behindCode, galaxyBehind } from './lens/galaxy-behind';
import { COPIES, withSecond } from './lens/second-images';
import { pointRows, starSky } from './lens/points';
import { readsSky } from './lens/scene';
import { slideOf } from './lens/slide';
import type { SkyReader } from './body/hole/layer';
import { faceAxes, placeOf, type FarSky } from './volume/far-sky';
import farSkyWgsl from '../shaders/photometric/far-sky.wgsl?raw';
import farSkyLightWgsl from '../shaders/photometric/far-sky-light.wgsl?raw';
import farSkyReadWgsl from '../shaders/photometric/far-sky-read.wgsl?raw';
import layerFrontWgsl from '../shaders/photometric/body/front.wgsl?raw';
import { BodyPass } from './body/pass';
import { browserShelf } from '../engine/shelf';
import type { Cell } from '../engine/kind';
import { tree } from '../kinds/tree/index';
import { branchCell } from '../small/branch';
import { workerCrew } from '../engine/crew';
import { Jobs } from '../engine/jobs';
import { ItemHost } from '../engine/surface/host';
import { Near } from '../engine/solid/near';
import { KINDS } from '../kinds/index';
import { systemFrames, type BodyScene } from './body/scene';
import { flightFrames } from './scene/frames';
import flowWgsl from '../shaders/photometric/volume/flow.wgsl?raw';
import { STUDY_HOST_WGSL } from './study/study-wgsl';
import { isStudy, studyBuild } from './study/index';
import { isShellStudy, shellStudy } from './study/shells';
import carriedWgsl from '../shaders/photometric/volume/carried.wgsl?raw';
import { FLOW_SLOTS, seededJets, type FlowSpec } from './volume/flow';
import { withFlow } from './volume/flow-wgsl';
import { bentStars, STAR_BEND_BINDING, STAR_BEND_BYTES } from './lens/stars';
import dustFieldWgsl from '../shaders/photometric/dust-field.wgsl?raw';
import { DustVolume, DV_ACC_FRAMES } from './dust-volume';
import splatLodWgsl from '../shaders/photometric/splat-lod.wgsl?raw';
import { unpackLight } from './gpu/packed-light';
import { skyAndLensingShaderCode, SKY_AND_LENSING_SOURCES } from './sky-and-lensing-shader';
import { resolveWgslModule } from './gpu/wgsl-modules';
import pictureAverageWgsl from '../shaders/photometric/picture-average.wgsl?raw';
import pictureMotionWgsl from '../shaders/photometric/picture-motion.wgsl?raw';
import { reconOptions } from './reconstruct/options';
import { viewPose } from './reconstruct/motion';
import { historyKey, TemporalAA } from './reconstruct/taa';
import tileCullCountWgsl from '../shaders/photometric/tile-cull-count.wgsl?raw';
import tilePrefixScatterWgsl from '../shaders/photometric/tile-prefix-scatter.wgsl?raw';
import tileRadiativeRasterWgsl from '../shaders/photometric/tile-radiative-raster.wgsl?raw';
import lookPassWgsl from '../shaders/photometric/look.wgsl?raw';
import tileSortWgsl from '../shaders/photometric/tile-sort.wgsl?raw';
import defaultsRaw from './procedural_defaults.json';
import { TOO_SHORT, mat3ToQuat,
  cameraAhead,
  cameraEye,
  cameraFocalPx,
  cameraViewKey,
  cameraFrame,
  cameraRotationMatrix,
  projectPoint3DToScreen,
  resolveCameraGeometry,

  type CameraGeometryPolicy,
  type CameraState,
  type FlightFrames,
  onTurningGround,
  clearance,
} from '../core/camera';
import {
  AUTO_EXPOSURE_HIST_BINS,
  PHYSICAL_CAMERA_PRESETS,
  atRotator,
  ocularRmsNm,
  computeCameraPixelScaleArcsec,
  resolveCameraPresetForState,
  type PhysicalCameraConfig,
  METERING_PATTERNS,
} from './camera-optics';
import {
  LINEAR_TAPS,
  MAX_LOD_PASSES,
  TILE_ROWS,
  autoExposurePass,
  composeDisplayPass,
  lookPass,
  createFrameContext,
  displayGraph,
  dustVolumePass,
  filmSceneGraph,
  clearTilesPass,
  cullCountPass,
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
import { generateProceduralSplats, type GeneratedSplatBuffers } from './procedural';
import {
  BAND_LUT_TOTAL_VEC4S,
  channelExposure,
  drawsClearGas,
  hydrogenLineFlux,
  bandScattering,
  compileBandLut,
  galaxyRedshifts,
  observationAt,
  idealSpectralView,
  compileLineTapLut, nebularGroupLight, studyLight, youngLight,
  flowLineRows,
  FLOW_LINE_VEC4S,
  displayStretch,
  transportKey,
  lineTapWavelengthsUm,
  displaySupplements,
  SURVEY_PRESETS,
  resolveBandWavelengthsUm,
  bandRedshift,
  channelBands,
  channelWidths,
} from './spectra';
import {
  CameraStarfieldRefiner, HELD_CELLS, starInputs,
  type CameraStarfieldStats,
  type OctreeCellDebugBox,
} from './subsystems/camera-starfield';
import { tierBudgets } from './subsystems/galaxy-field';
import { FramePieces } from './gpu/pieces';
import { SUBMIT_BUDGET_MS, splitEncoder, type SubmitCut } from './gpu/submit-budget';
import { deviceMemoryBudget, heapPressured } from './gpu/memory-budget';
import { observingSite } from './observe/budget';
import { besideLook, lookIn, sceneLevels, worldMeter, worldShare } from './observe/scene-exposure';
import { displayLevels, lookLevel, meterWeights, PRESS_STRETCH } from './observe/tone';
import { whiteFor } from '../graph/looks';
import { LookPass } from './gpu/look';
import { litUse, UNLIT } from './body/develop';
import { VtTree } from './volume/tree';
import { surroundingGalaxies } from './scene/dark-surroundings';
import { DarkMatterPass } from './gpu/dark-matter';
import { FirstLight, type Eye as FirstEye } from './gpu/first-light';
import { firstLightOf, standsAt, type FirstLightSettings } from '../early/settings';
import { zAt } from '../early/far';
import { EARLY, WEB } from '../early/ask';
import { EarlyWeb } from './gpu/early-web';
import { FirstGas } from './gpu/first-gas';
import { webViewOf, type WebView } from '../early/web-view';
import { isLit } from '../early/first-gas-view';
import { leaving } from '../early/flight';
import { youngOf } from '../early/young-view';
import { seedOf } from '../names/universe';
import { NumbersPass } from './gpu/numbers';
import { WorldMapPass, laidRow, worldPictures } from './gpu/world-map';
import { SensePass } from '../senses/pass';
import { NightPass } from '../senses/night-pass';
import { darkOnly, darkSettings, darkShutter } from './observe/dark-matter-look';
import { buildDarkScene, type DarkScene } from './scene/dark-matter-scene';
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

/** A pass's shader with every file it imports. A new import needs its entry here (renderer-shaders.test.ts). */
export function resolveShaderImports(src: string): string {
  return resolveWgslModule('entry.wgsl', {
    ...SKY_AND_LENSING_SOURCES,
    'entry.wgsl': gasShader(src, USE_GAS_FIELD),
    'field-tiles.wgsl': fieldTiles,
    'meter-bins.wgsl': meterBinsWgsl,
    'light-reading.wgsl': lightReadingWgsl,
    'tile-sort.wgsl': tileSortWgsl,
    'dust-volume-common.wgsl': dustVolumeCommonWgsl,
    'dust-reads.wgsl': dustReadsWgsl,
    'dust-volume-jitter.wgsl': dustVolumeJitterWgsl,
    'dust-knots.wgsl': dustKnotsWgsl,
    'dust-closure.wgsl': dustClosureWgsl,
    'far-sky.wgsl': farSkyWgsl,
    'far-sky-light.wgsl': farSkyLightWgsl,
    'picture-motion.wgsl': pictureMotionWgsl,
    'dust-volume-integrate.wgsl': dustVolumeIntegrateWgsl,
    'stellar-field.wgsl': stellarFieldWgsl,
    'dust-field.wgsl': dustFieldWgsl,
    '../../core/rng.wgsl': rngWgsl,
    '../../core/noise.wgsl': noiseWgsl,
  });
}

/** Optics of the ideal view at any wavelength (idealSpectralView): the ideal camera's in V. */
const IDEAL_VIEW_UM: [number, number, number] = [0.55, 0.55, 0.55];
/** Range of the background galaxy and foreground star spectra, um. */
const SKY_MODEL_UM = [0.0912, 1000] as const;
/** Byte offset of the stored flows' line rows in the band table buffer (tile-cull-count.wgsl line_flux). */
const FLOW_LINES_AT = MAX_SYSTEMS * 4 * BAND_LUT_TOTAL_VEC4S * 16 + 16;
const TILE_ENTRY_BYTES = Uint32Array.BYTES_PER_ELEMENT;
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
  dustVolumeMs?: number;
  dustDepositMs?: number;
  prefixMs: number;
  scatterMs: number;
  sortMs: number;
  rasterTilesMs: number;
  filterRasterMs: number;
  filterSceneMs: number;
  filterTelescopeMs: number;
  fieldTilesMs?: number;
  sceneMs: number;
  /** The picture averaged over frames. */
  averageMs?: number;
  telescopeMs: number;
  autoExposureMs?: number;
  lookMs?: number;
  composeSkyMs: number;
  /** Film camera chain: first film compute pass to the scan draw (slot 14). */
  filmMs?: number;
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
      if (s < 17 && s !== 13 && s !== 15 && s !== 14 && s !== 16 && e > beforeScene) beforeScene = e;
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
  const dustVolumeMs = durMs(29);
  const dustDepositMs = durMs(30);
  const prefixMs = durMs(9);
  const scatterMs = durMs(10);
  const sortMs = durMs(11);
  const rasterTilesMs = durMs(12);
  const telescopeMs = durMs(13);
  const averageMs = durMs(17);
  const autoExposureMs = durMs(18);
  const lookMs = durMs(15);
  const filmMs = durMs(14);
  // Metal can timestamp the full-screen triangle during earlier compute.
  // Bound fragment time by its own dependencies, never a later convolution.
  const end = (slot: number) =>
    activeMask & (1 << slot) ? (u64[baseWordOffset + 2 * slot + 1] ?? 0n) : 0n;
  const fieldTilesMs = durMs(28);
  // Field tiles depend on nothing the march writes, so Metal may run them
  // before the dust deposit and march. The scene draw still waits for the
  // raster: bound it by both, or it absorbs the march.
  const sceneAfter = end(28) > beforeScene ? end(28) : beforeScene;
  const sceneMs = durMs(19, sceneAfter);
  const composeSkyMs = durMs(16, end(15) || end(18) || end(13) || end(19) || beforeScene);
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
  const volumetricsMs = extSplatMs + extResolveMs + dustVolumeMs + dustDepositMs;
  const composeMs =
    fieldTilesMs + composeSkyMs + autoExposureMs + lookMs + telescopeMs + averageMs + sceneMs + filterTelescopeMs + filterSceneMs + filmMs;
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
      dustVolumeMs,
      dustDepositMs,
      prefixMs,
      scatterMs,
      sortMs,
      rasterTilesMs,
      filterRasterMs,
      filterSceneMs,
      filterTelescopeMs,
      fieldTilesMs,
      sceneMs,
      averageMs,
      telescopeMs,
      autoExposureMs,
      lookMs,
      composeSkyMs,
      filmMs,
    },
  };
}

export interface FrameTelemetry {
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
  /** The dust march is still adding frames to its running mean. */
  /** Nothing was drawn: shaders are being made, and the picture before stays. */
  held?: boolean;
  /** The whole scene is on the screen, dust and all, however much it still refines. */
  stands?: boolean;
  /** It still accumulates, but drawing again would show the same: something is being made, and will call. */
  waiting?: boolean;
  /** Part of a star system is still being made, by a worker or as a shader. It calls for a frame when it comes; until then this picture is not the finished one. */
  unfinished?: boolean;
  /** A shader of the star system is being compiled: the page's waiting line says so. */
  preparing?: boolean;
  dustAccumulating?: boolean;
  /** The picture has the temporary optics; the exact ones are being computed. */
  opticsPending?: boolean;
  /** The frame reused the previous optical samples and redrew only detector and display. */
  detectorOnly?: boolean;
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
 * The raster stage reads tiled transport including scattering, before sky composition.
 * `emissionNoDust` is the raster with extinction off. `lineHa` holds the
 * Case-B hydrogen lines Hα, Hβ, Hγ (R, G, B) before attenuation, each as
 * the flux of a top-hat one unit of ln(lambda) wide (spectra.ts
 * `compileLineTapLut`). `lineHaObserved` transports them through dust,
 * each channel at its own line's wavelength.
 * `tauVColumn` is `tauV` with ray termination off, for column statistics:
 * `tauV` stops accumulating once the clearest channel transmits 1.5e-3
 * (tau_V near 7.7). Each packet's optical depth is still clamped at 18.
 */
export type LinearSceneStage = LinearTapName | 'tauV' | 'tauVColumn' | 'emissionNoDust' | 'lineHa' | 'lineHaObserved';
const isTauStage = (stage: LinearSceneStage) => stage === 'tauV' || stage === 'tauVColumn';

// Taps derived from the raster by obs and LUT changes, not by new passes.
function linearTapOf(stage: LinearSceneStage): LinearTapName {
  return isTauStage(stage) || stage === 'emissionNoDust' || stage === 'lineHa' || stage === 'lineHaObserved' ? 'raster' : stage;
}

function meterPattern(obs: ObsState, survey: boolean) {
  return survey ? 0 : Math.max(0, METERING_PATTERNS.indexOf(obs.meteringMode ?? 'matrix'));
}

export class PhotometricGalaxyRenderer extends RendererOwner {
  constructor(canvas: HTMLCanvasElement) {
    super(canvas, RenderResources);
  }
}

// History restores the same fields in export order. A film or lens
// edit must not invalidate the stellar trees just because the property
// insertion order changed. Preserve nested data and ordered arrays.
function orderedFields<T extends object>(params: T) {
  const keys = Object.keys(params).sort() as (keyof T)[];
  return Object.fromEntries(keys.map(key => [key, params[key]]));
}

/** Room for the sources in the cone of view before any was projected. */
const CONE_FIRST = 256 << 10;
/** A worker that has not answered for so long hangs. */
const BUILDER_PATIENCE_MS = 60_000;
/** catalogue-worker.ts: this one has no helper of its own. */
const SKETCH_WORKER = 'sketch';
export function catalogueKey(params: ProceduralGalaxyParams) {
  // Stored flows are placed over the finished galaxy.
  const { flows: _flows, jets: _jets, study: _study, ...galaxy } = params;
  return JSON.stringify(orderedFields(galaxy));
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
  submittedTimings?: Promise<GpuPassTimingsMs | undefined>;
  lastGpuPassTimings: GpuPassTimingsMs | null = null;
  /** Record per-pass timestamps. Off unless the perf panel, the benchmark or a tool asks (cache audit #15). */
  profiling = false;

  // Compute & presentation pipelines
  private lodPipe: GPUComputePipeline | null = null;
  private clearTilesPipe: GPUComputePipeline | null = null;
  private cullCountPipe: GPUComputePipeline | null = null;
  private prefixTilesPipe: GPUComputePipeline | null = null;
  private scatterTilesPipe: GPUComputePipeline | null = null;
  private shortSortPipe!: GPUComputePipeline;
  private shortSortBg: GPUBindGroup | null = null;
  private sortTilesPipe: GPUComputePipeline | null = null;
  private rasterTilesPipe: GPUComputePipeline | null = null;
  private autoExpHistPipe: GPUComputePipeline | null = null;
  private autoExpAdaptPipe: GPUComputePipeline | null = null;
  private skyDisplayPipe: GPURenderPipeline | null = null;
  private skyLinearPipe: GPURenderPipeline | null = null;
  private exposeCells!: GPUComputePipeline;
  private displayCells!: GPURenderPipeline;
  private cellPlane?: GPUBuffer;
  private cellWrite?: GPUBindGroup;
  private cellRead?: GPUBindGroup;
  private lookEntries: GPUBindGroupEntry[] = [];
  private skyShaderMod!: GPUShaderModule;
  private encoding: CanvasOutput['encoding'] = 'sdr';
  private outputRequest = '';
  private readonly highRange = globalThis.matchMedia?.('(dynamic-range: high)');
  // Reading MediaQueryList.matches every frame costs a style query; follow its changes instead.
  private highRangeMatches = (() => {
    this.highRange?.addEventListener?.('change', event => { this.highRangeMatches = event.matches; });
    return !!this.highRange?.matches;
  })();
  private displayLuts!: Record<DisplayGamut, GPUBindGroupEntry[]>;
  private gamut: DisplayGamut = 'srgb';

  // 1-shot baked 128^3 3D astrophysical turbulence texture & repeat trilinear sampler (2.0 MiB)
  private turb3dTex: GPUTexture | null = null;
  private turb3dView: GPUTextureView | null = null;
  private turb3dSampler: GPUSampler | null = null;

  // Dual-Cascade 96x96x64 3D Extinction Volume + clamp-to-edge trilinear sampler

  private film?: FilmPass;
  get filmReading() { return this.film?.reading; }
  telescope?: TelescopePass;
  private opticsPipe?: GPURenderPipeline;
  private opticsBg: GPUBindGroup | null = null;
  private opticsEntries: GPUBindGroupEntry[] = [];
  private linearEntries: GPUBindGroupEntry[] = [];
  private opticalCamera!: PhysicalCameraConfig;



  // Persistent GPU uniform & LUT buffers
  private obsBuf: GPUBuffer | null = null;
  private sceneTilesPipe!: GPUComputePipeline;
  private sceneTilesBg!: GPUBindGroup;
  private skyCellsPipe!: GPUComputePipeline;
  private skyCellsBg!: GPUBindGroup;
  private fieldKnotsPipe!: GPUComputePipeline;
  private fieldKnotsBg!: GPUBindGroup;
  private fieldTestsPipe!: GPUComputePipeline;
  private fieldTestsBg!: GPUBindGroup;
  private fieldPrepared?: GPUBuffer;
  /** The smooth sky behind the galaxy on cells of two pixels (scene-tiles.wgsl). */
  private skyCells?: GPUTexture;
  private skyCellsSampler!: GPUSampler;
  private tileField = false;
  private fieldBuffer!: GPUBuffer;
  private fieldKey = '';
  private localKey = '';
  private readonly workerModelKeys: string[] = [];
  // Catalogue resident in the worker for stellarCones requests.
  private workerStellarData?: object;
  private workerStellarKey = '';
  private coneKey = '';
  /** Mean light of the deep field for wide views, and the one the shader holds. */
  private fieldMeans = { wide: [0, 0, 0], set: '' };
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
  private allocatedSplatSlots = 0;
  private residualsDirtyFromFixture = false;
  // Pairs of a resolved star and a tile it covers. The busiest view inside the
  // Milky Way needs 43,000. Tiles beyond the pool take the spill pass. A
  // multiple of 256, so its f32 copy in obs.tile_cfg.w is exact.
  maxTilePairs = 1 << 20;

  private tileCountsBuf: GPUBuffer | null = null;
  private tileOffsetsBuf: GPUBuffer | null = null;
  private spillDispatch: GPUBuffer | null = null;
  private spillPipe: GPUComputePipeline | null = null;
  private spillBg: GPUBindGroup | null = null;
  private tileCursorsBuf: GPUBuffer | null = null;
  private readonly mobile = deviceMemoryBudget().mobile;
  private tileEntriesBuf: GPUBuffer | null = null;
  private allocatedTiles = 0;

  private fgEmissionBuf: GPUBuffer | null = null;
  private boundResult?: GPUBuffer;
  private fgTransBuf: GPUBuffer | null = null;

  // Cached persistent GPUBindGroups
  private lodPassBgs: (GPUBindGroup | null)[] = [null, null, null, null, null];
  private clearBg: GPUBindGroup | null = null;
  private cullBg: GPUBindGroup | null = null;
  private prefixBg: GPUBindGroup | null = null;
  private scatterBg: GPUBindGroup | null = null;
  private readonly rowOffsets: GPUBuffer[] = [];
  private sortBg: GPUBindGroup | null = null;
  private rasterBg: GPUBindGroup[] | null = null;
  private autoExpHistBg: GPUBindGroup | null = null;
  private autoExpAdaptBg: GPUBindGroup | null = null;
  private displayBundle?: GPURenderBundle;
  private skyDisplayBg: GPUBindGroup | null = null;
  private lookPass!: LookPass;
  private darkPass?: DarkMatterPass;
  private firstLight?: FirstLight;
  private earlyWeb?: EarlyWeb; private firstGas?: FirstGas; private webDrawn: WebView | null = null;
  /** How the first light is drawn in this frame, and from where; null when no band shows it. */
  private firstDrawn: { settings: FirstLightSettings; eye: FirstEye; waves: number[] } | null = null;
  /** The views of the numbers (observe/numbers.ts), made when one is first asked for. */
  private numbersPass?: NumbersPass;
  get numbers() { return this.numbersPass; }
  /** The views by echo and laser (senses/), made when one is first asked for; the eye over the ground, m. */
  private sensePass?: SensePass; private nightPass?: NightPass; private highM = 0;
  private mapPass?: WorldMapPass; private flight: FlightFrames | null = null;
  private darkScene?: { key: string; tree: VtTree; scene: DarkScene };
  /** Stands in until the march has built the scene's tree, or for a scene without gas. */
  private darkTree?: { model: string; tree: VtTree };
  private skyLinearBg: GPUBindGroup | null = null;

  // Reusable zero-allocation CPU uniform scratch buffers
  private readonly obsBytes = new ArrayBuffer(320);
  private readonly obsF32 = new Float32Array(this.obsBytes);
  private readonly obsU32 = new Uint32Array(this.obsBytes);
  private opticalView = '';
  private opticalFrame: FrameTelemetry | null = null;
  /** Something came while a frame was being drawn: its light is not kept as finished. */
  private renewed = false;
  /** The light must be drawn anew, whoever finds out and whenever: also in the middle of a frame, for the next one. */
  private readonly renew = () => { this.renewed = true; this.opticalFrame = null; this.owner.onOpticsReady?.(); };
  private filmSceneKey?: string;
  private readonly camOpticsF32 = new Float32Array(64);
  private readonly autoExpUniF32 = new Float32Array(72);
  private lastAutoExpEnabled = false;
  /** The share of the way that exposure and display levels go to this frame's reading. */
  lightShare = 1;
  /** The most light a pixel gives to a look's glare, in units of white; 0: all of it. On a map a sun is drawn as its small self. */
  glareMost = 0;
  /** Since the last frame; endless after a cut, when nothing may still be on its way. */
  frameSeconds = Infinity;
  /** Set for the picture that a flash is in, and only for it: how long its shutter is open, s (engine/light/carried-lamps.ts). */
  flashS: number | null = null;
  private prevSpotPx: [number, number] | null = null;
  private readonly lodUniBytes = new ArrayBuffer(32);
  private readonly lodUniU32 = new Uint32Array(this.lodUniBytes, 0, 4);
  private readonly lodUniF32 = new Float32Array(this.lodUniBytes, 16, 4);
  private readonly zeroVolUniform = new Float32Array(new ArrayBuffer(VOLUMETRIC_UNIFORM_FLOATS * 4));

  private readonly hierarchy: FourArySplatHierarchy;
  private clusters = new ClusterFrame(new Float32Array());
  private nearGroups = new NearGroups();
  /** The bands of the display, then of each filter layer. */
  private bandTables: Float32Array[] = [];
  // Session frames may keep the previous transfer plan while the worker
  // builds one for a new pixel scale. The session redraws on arrival.
  private deferOptics = false;
  private readonly starfield: CameraStarfieldRefiner;
  private readonly stellarField = new StellarField();
  private readonly volCompiler = new VolumetricLightingCompiler();
  private readonly dustVolume = new DustVolume();
  private body!: BodyPass;
  private items!: ItemHost;
  private jobsMade?: Jobs;
  /** The one queue of work for the engine's workers (engine/jobs.ts); its workers start with the first job. */
  private get firstLights(): FirstLight { return this.firstLight ??= this.lease!.scope('First light', () => new FirstLight(this.device!, () => { this.invalidateBindGroups(); this.dustVolume.onReady?.(); })); }
  /** The first light in this frame's bands: made, or given back when none shows it (early/settings.ts). */
  private followFirstLight(obs: ObsState, camera: CameraState, waves: number[], r: ArrayLike<number>, focal: number, position: ArrayLike<number>, fixture: boolean, scale: number): void {
    const place = this.owner.universe?.stands?.(position, scale * (1 + obs.redshiftZ)), axes = place?.axes ?? [[1, 0, 0], [0, 1, 0], [0, 0, 1]], row = (o: number): [number, number, number] => [0, 1, 2].map(i => r[o]! * axes[0]![i]! + r[o + 1]! * axes[1]![i]! + r[o + 2]! * axes[2]![i]!) as [number, number, number];
    // The web, over the picture: without the universe's sky, from the place of its usual home.
    this.webDrawn = fixture ? null : webViewOf(obs, seedOf(obs), { eye: place?.place ?? [136.5, 224, 123.5], rows: [row(0), row(3), row(6)], tan: camera.width / 2 / focal });
    if (this.webDrawn) (this.earlyWeb ??= this.lease!.scope('The web', () => new EarlyWeb(this.device!))).update(this.jobs, this.webDrawn, camera.width, camera.height, this.dustVolume.converge);
    else if (this.earlyWeb) { this.earlyWeb.destroy(); this.earlyWeb = undefined; this.jobs.begin(WEB); }
    const early = fixture ? null : isLit(obs.web) ? obs.web : youngOf(obs);
    if (early) (this.firstGas ??= this.lease!.scope('The first gas', () => new FirstGas(this.device!))).update(this.jobs, seedOf(obs), early, camera.width, camera.height, this.dustVolume.converge);
    else if (this.firstGas) { this.firstGas.destroy(); this.firstGas = undefined; this.jobs.begin(WEB); }
    const at = standsAt(obs, place?.at ?? null), settings = fixture ? null : firstLightOf(obs, obs.surveyPreset === 'custom_lambda', waves, zAt(Math.hypot(...at)), at);
    if (!settings) { this.firstDrawn = null; if (this.firstLight?.drop()) { this.invalidateBindGroups(); this.jobs.begin(EARLY); } return; }
    const eye: FirstEye = { rows: [row(0), row(3), row(6)], focal, width: camera.width, height: camera.height, at };
    this.firstDrawn = { settings, eye, waves };
    if (this.firstLights.update(this.jobs, settings, eye, waves, this.dustVolume.converge)) this.invalidateBindGroups();
  }
  /** Height of the waves about the eye, foot to crest, m. */
  get waveM(): number { return this.body.life?.waves.tallM ?? 0; }
  private solidsMade?: Near;
  /** What stands about somebody on foot, as something that stops a body. */
  get solids(): Near { return this.solidsMade ??= new Near(this.owner.things.index, () => this.jobs); }
  private get jobs(): Jobs { return this.jobsMade ??= new Jobs(workerCrew(() => new Worker(new URL('../kinds/worker.ts', import.meta.url), { type: 'module' })), undefined, browserShelf()); }
  private drawn?: DrawnStage;
  /** The stage of the drawn looks, once one has been drawn: its files are made from it (drawn/export.ts). */
  get drawing() { return this.drawn ?? null; }
  /**
   * Resolves when the next snapshot frame can be the converged image: the
   * brick tree's scene is built. A snapshot frame then marches every
   * accumulated frame and fills every brick it reads (save PNG awaits this).
   */
  async complete(): Promise<void> {
    await this.bodiesAsked; await this.body?.whole();
    await this.dustVolume.whenBuilt(!!this.body?.scene);
  }
  /** After a frame that gathered all its light at once: the next ones settle the view as they do after a movement. */
  settleAnew(): void { this.dustVolume.restartMean(); }
  /** The frame's compiled volumetric uniform (dust volume cache key). */
  private dustVolumeVol: Float32Array | null = null;
  /** For frames that cannot wait on screen for it: what the page must fetch for this film is here. */
  async filmFetched(obs: ObsState): Promise<void> { if (obs.filmDevice && obs.filmDevice !== 'telescope') await FilmPass.loadFilm(obs.filmDevice); }
  // The first also builds star lists. Together they share the cell lattice.
  private readonly workers: Prefetch[] = [];
  get prefetch(): Prefetch | undefined { return this.workers[0]; }
  private lastFieldPose = '';
  private previousCameraMs = 0;
  private previousCamera?: CameraState;
  private readonly populationWeights = new PopulationWeights();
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

  /** The march's counters (volume/bindings.ts VtStatsWord) since the scene was made, or, with their longest walks, over what `draw` draws. */
  async marchReport(draw?: () => Promise<unknown>) {
    const volume = this.dustVolume;
    if (draw) {
      volume.vt?.resetStats();
      const counted = volume.vtCount;
      volume.vtCount = true;
      try { await draw(); await this.waitForGpuIdle(); } finally { volume.vtCount = counted; }
    }
    return volume.vt ? { ...await volume.vt.readStats(), trouble: volume.vt.trouble, galaxies: volume.vt.galaxies } : null;
  }
  private residentStars?: Float32Array;
  private lastModelKey = '';
  private lastParamsEpoch = -1;
  private lastLutKey = '';
  private cachedLut: ReturnType<typeof compileBandLut> | null = null;
  private currentData: GeneratedSplatBuffers | null = null;
  private currentBaseStarCount = 0;
  private currentDynamicCap = 0;
  /** Of the stars that are found for the view a lower level takes fewer: the faintest seen from here go, and fade out before they do. */
  private get dynamicCap(): number { return this.lease?.tier ? Math.min(this.currentDynamicCap, tierBudgets('laptop_32k').octreeDynamicCap) : this.currentDynamicCap; }
  private modelRebuilds = 0;
  private inFlightGpuFrames = 0;
  // Pass-graph context, reused across frames; its bindings are refreshed before each execution.
  private readonly frameBindings = this.lateBindings();
  private readonly frameCtx: FrameContext = createFrameContext(
    this.frameBindings,
    (slot, enabled) => this.tsWritesForSlot(slot, enabled),
    (slot, enabled) => this.renderTsWritesForSlot(slot, enabled),
  );
  private readonly lodDispatches: LodDispatch[] = [];
  /** The stages that clean the picture (docs/reconstruction.md); ?recon= sets them. */
  recon = reconOptions(typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('recon'));
  private average?: TemporalAA;

  // A scan includes the complete meter, optics, chemistry and print.
  // Do not enqueue a second stale development behind the current one.
  // Reserve the second slot for user edits. Command encoding and queue
  // transfer can then overlap presentation of the previous scan.
  // A converging readback waits between its march submits and owns the
  // frame context meanwhile. Submitted work estimated at a whole submit
  // budget or more keeps a slow device to one frame in flight.
  isGpuQueueSaturated(edit = false): boolean {
    return this.readbacks > 0 || this.inFlightGpuFrames >= (this.film && !edit ? 1 : 2) ||
      (!edit && this.inFlightGpuFrames > 0 && this.dustVolume.clock.inFlightMs >= SUBMIT_BUDGET_MS);
  }
  private readbacks = 0;
  private readbackQueue: Promise<unknown> = Promise.resolve();

  /** Wait until all submitted WebGPU command buffers have finished executing. */
  /** The dust march is still adding frames to its running mean (the display keeps drawing until it holds). */
  get dustAccumulating(): boolean {
    if (this.nearGroups.pending || this.firstLight?.pending || this.earlyWeb?.pending || this.firstGas?.pending) return true;
    return this.dustVolume.accumulating;
  }

  async waitForGpuIdle(): Promise<void> {
    if (this.device) {
      await this.device.queue.onSubmittedWorkDone();
      this.lease!.check();
    }
  }

  /** Snapshot the most recently submitted tile pass only when requested by tests or perf. */
  async readTileDiagnostics() {
    const { device, tileCountsBuf, tileCursorsBuf, tileOffsetsBuf } = this;
    const n = this.frameCtx.numTiles;
    if (!device || !tileCountsBuf || !tileCursorsBuf || !tileOffsetsBuf || !n) {
      throw new Error('Render a WebGPU frame before reading tile diagnostics');
    }
    const staging = device.createBuffer({
      label: 'tile diagnostics, read',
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
    private readonly lease?: Lease, private readonly keep?: LastPicture) {
    this.canvas = canvas;
    this.hierarchy = hierarchy;
    this.starfield = new CameraStarfieldRefiner(false, owner.short ? 1024 : HELD_CELLS);
    this.spawnTasksWords = new Uint32Array(Math.max(1024, this.hierarchy.maxSpawnsPerFrame) * 4);
    // The worker has its own URL. Non-default experiment flags must
    // stay on the path which loaded the page's galaxy model.
    if (lease && !owner.short && USE_GAS_FIELD && !USE_GALAXY_POTENTIAL && typeof Worker !== 'undefined') this.startBuilder();
    if (lease && !owner.short && typeof Worker !== 'undefined') {
      const cores = navigator.hardwareConcurrency ?? 4;
      for (let i = 0; i < (cores > 4 ? 2 : 1); i++) this.workers.push(new Prefetch(msg => {
        if (msg.field) {
          if (msg.modelKey === this.lastModelKey) this.stellarField.ingest(msg.field);
        } else this.starfield.ingestPrefetchedCells(msg.modelKey, msg.entries);
      }, owner.notice, reason => {
        owner.workerRestarts++;
        owner.workerReason = reason;
      }, () => heapPressured()));
    }
  }

  /**
   * Commands that a frame counted as sent were refused or given up. All that is kept from frame to frame on the device is made
   * again: spawned packets, bricks, maps, sums, the star map, light tables, the running mean.
   */
  forget(): void {
    this.average?.reset();
    this.hierarchy.clearCache();
    this.dustVolume.forget();
    this.items?.forget();
    this.filmSceneKey = undefined;
    this.opticalView = '';
    this.invalidateBindGroups();
  }

  /** The pieces of the frame being recorded; none for the detector's and the dark matter frames, which go whole. */
  private pieces: FramePieces | null = null;
  /** Whether nothing was refused from now on, asked once the work is done. */
  private frameSound(lease: Lease) {
    const { refusals } = lease;
    return () => lease.settled().then(() => lease.refusals === refusals, () => false);
  }

  /** Free memory without touching the picture's quality, dearest leisure first. Returns what went; null: nothing is left but quality. */
  shed(): string | null {
    while (this.shedding < 3) {
      const step = this.shedding++, gone: string[] = [];
      if (step === 0) {
        if (this.dustVolume.shed()) gone.push('pages and copies of the dust march');
        if (this.average?.shed()) gone.push('average of the picture');
        this.recon.taa = this.recon.layers = false; this.dustVolume.wander = 0;
        if (this.previewFilm) { this.previewFilm.destroy(); this.previewFilm = undefined; gone.push('film preview'); }
        if (this.darkPass) { this.darkPass.destroy(); this.darkPass = undefined; gone.push('dark matter view'); }
        if (this.numbersPass) { this.numbersPass.destroy(); this.numbersPass = undefined; gone.push('views of the numbers'); }
        if (this.firstLight?.drop()) { this.invalidateBindGroups(); gone.push('first light'); }
        if (this.earlyWeb) { this.earlyWeb.destroy(); this.earlyWeb = undefined; gone.push('the web'); }
        if (this.firstGas) { this.firstGas.destroy(); this.firstGas = undefined; gone.push('the first gas'); }
        if (this.mapPass) { this.mapPass.destroy(); this.mapPass = undefined; gone.push('map of a world'); }
        if (this.sensePass) { this.sensePass.destroy(); this.sensePass = undefined; gone.push('views by echo and laser'); }
        if (this.nightPass) { this.nightPass.destroy(); this.nightPass = undefined; gone.push('night vision'); }
        this.history.clear();
        gone.push('earlier scenes', 'transfer plans');
      } else if (step === 1) {
        if (!this.body.shed()) continue;
        this.owner.landLayers = 1;
        gone.push('ground pages, all but one layer');
      } else if (this.film) { this.film.destroy(); this.film = undefined; gone.push('film planes'); } else continue;
      this.remake();
      return gone.join(', ');
    }
    return null;
  }
  private shedding = 0;

  /** The planes and lists sized by the picture and the scene, one of which could not be made, are made again by the next frame. */
  private remake(): void {
    this.telescope?.destroy();
    this.telescope = undefined;
    this.fgEmissionBuf?.destroy();
    this.fgEmissionBuf = null;
    this.allocatedTiles = this.allocatedSplatSlots = 0;
    this.lastModelKey = ''; this.lastParamsEpoch = -1;
    this.dustVolume.remake();
    this.body.remake();
    this.items.remake();
    retire(this.device!, this.cellPlane);
    this.cellPlane = undefined;
    this.forget();
  }

  dispose() {
    this.drawn?.destroy();
    this.film?.destroy();
    this.average?.destroy();
    this.telescope?.destroy();
    this.dustVolume.destroy();
    this.items?.destroy();
    this.jobsMade?.stop();
    this.body?.destroy();
    this.previewFilm?.destroy();
    for (const worker of this.workers) worker.stop();
    this.builder?.terminate();
    this.sketcher?.terminate();
    this.nearGroups.destroy();
    try { this.context?.unconfigure(); } catch { /* A reset may already have detached the drawable. */ }
    this.hierarchy.clearCache();
    this.darkPass?.destroy();
    this.numbersPass?.destroy(); this.sensePass?.destroy(); this.nightPass?.destroy(); this.mapPass?.destroy();
    this.device = null;
  }

  getStructureAnchors(): readonly import('./subsystems/galaxy-field').ClusterNebulaAnchor[] {
    return this.currentData?.structureCtx.anchors ?? [];
  }

  /** The galaxy's star-forming regions that have maps of their own. */
  getRegions(): readonly import('./volume/hii-clusters').HiiCluster[] { return this.currentData?.structureCtx.hii?.clusters ?? []; }
  /** What the galaxy in the picture is made of; null while there is none. */
  get structure() { return this.currentData?.structureCtx ?? null; }

  private invalidateBindGroups(): void {
    this.opticalFrame = null;
    this.average?.unbind();
    this.dustVolume.invalidate();
    this.lodPassBgs = [null, null, null, null, null];
    this.clearBg = null;
    this.cullBg = null;
    this.prefixBg = null;
    this.scatterBg = null;
    this.shortSortBg = null;
    this.sortBg = null;
    this.rasterBg = null;
    this.spillBg = null;
    this.autoExpHistBg = null;
    this.autoExpAdaptBg = null;
    this.displayBundle = undefined;
    this.skyDisplayBg = null;
    this.skyLinearBg = null;
  }

  async build(lease: Lease) {
    const [srgb, p3] = await Promise.all([
      loadDisplayLut(lease.device, 'srgb', lease, false),
      loadDisplayLut(lease.device, 'display-p3', lease, false),
    ]);
    let made: Promise<unknown>[] = [];
    lease.scope('Graphics initialisation', () => {
      this.displayLuts = {srgb, 'display-p3': p3};
      made = this.buildResources(lease);
    });
    // What every picture needs, a few at a time. The rest is made when something asks for it.
    await Promise.all(made);
    lease.check();
  }

  private buildResources(lease: Lease): Promise<unknown>[] {
    const {device} = lease, made: Promise<unknown>[] = [];
    const compute = (name: string, d: GPUComputePipelineDescriptor, set: (p: GPUComputePipeline) => void) => { made.push(computePipeline(device, name, d).then(p => { if (lease.active) set(p); })); };
    this.device = device;
    this.hasFloat32Blendable = device.features.has('float32-blendable');
    this.hasTimestampQuery = device.features.has('timestamp-query');
    const ctx = this.canvas.getContext('webgpu');
    if (!ctx) throw new Error('WebGPU canvas unavailable');
    this.context = ctx;
    this.encoding = 'sdr';
    this.outputRequest = '';
    this.gamut = 'srgb';
    this.format = navigator.gpu.getPreferredCanvasFormat();
    configureOutput(ctx, device, this.format, 'srgb', false);

    // 1. Bake seamless periodic 128^3 rgba8unorm 3D turbulence volume once at startup (< 1 ms)
    this.turb3dTex = device.createTexture({
      label: 'turbulence',
      size: [TURB_3D_RES, TURB_3D_RES, TURB_3D_RES],
      dimension: '3d',
      format: 'rgba8unorm',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.turb3dView = this.turb3dTex.createView({ dimension: '3d' });
    this.turb3dSampler = device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'nearest',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      addressModeW: 'repeat',
    });
    made.push(...this.lease!.scope('Dust volume', () => this.dustVolume.init(device, {
      spectra: resolveShaderImports(stellarSpectraWgsl),
      source: resolveShaderImports(stellarSourceWgsl),
      // The VolumeSampler library is inlined (dust-field.wgsl through the resolver).
      march: resolveShaderImports(MARCH_WGSL.replace('// #import ./volume/vt-sample.wgsl', `// #import ./dust-field.wgsl\n${VT_MARCH_WGSL}`)),
      spatial: dustVolumeSpatialWgsl,
      closureMarch: resolveShaderImports(dustClosureMarchWgsl),
      closureRead: resolveShaderImports(dustClosureReadWgsl),
      farSky: resolveShaderImports(farSkyReadWgsl),
      shells: resolveShaderImports(dustShellsWgsl),
      layersMarch: resolveShaderImports(dustLayersMarchWgsl),
      layers: resolveShaderImports(dustLayersWgsl), layersRays: dustLayersRaysWgsl,
      front: layerFrontWgsl,
      flow: flowWgsl, carried: carriedWgsl, study: STUDY_HOST_WGSL,
    })));
    this.body = this.lease!.scope('Bodies', () => new BodyPass(device, this.renew));
    this.dustVolume.onReady = this.renew;
    this.body.landLayers = this.owner.landLayers;
    this.body.jobs = () => this.jobs;
    this.body.plant = (ground, item) => { if (this.planted?.item === item) return; this.uproot(); this.planted = { cell: branchCell(ground), item }; this.owner.things.put(this.planted.cell, tree, [item]); };
    this.items = new ItemHost(device, this.body, this.owner.things, {
      kinds: KINDS, jobs: () => this.jobs,
      onReady: this.renew, leftOut: pass => this.owner.faults.passesOut.includes(pass),
    });
    this.owner.things.onChange = this.renew;
    this.body.without = id => id === 'living' ? this.owner.leftOut.has('living planet') : id === 'hole' && this.owner.leftOut.has('black hole');
    this.showBodies(this.owner.bodies);
    compute('bakePipe', { layout: 'auto', compute: { module: device.createShaderModule({ label: 'bake turbulence', code: bakeTurbulence3dWgsl }), entryPoint: 'main' } }, pipe => lease.scope('Bake turbulence', () => {
      const enc = device.createCommandEncoder(), pass = enc.beginComputePass(), n = TURB_3D_RES / 4;
      pass.setPipeline(pipe);
      pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: this.turb3dView! }] }));
      pass.dispatchWorkgroups(n, n, n);
      pass.end();
      device.queue.submit([enc.finish()]);
    }));

    compute('lodPipe', {
      layout: 'auto',
      compute: {
        module: device.createShaderModule({ label: 'lod spawn', code: resolveShaderImports(splatLodWgsl) }),
        entryPoint: 'main',
      },
    }, p => { this.lodPipe = p; });

    compute('cullCountPipe', {
      layout: 'auto',
      compute: {
        module: device.createShaderModule({ label: 'tile cull count', code: resolveShaderImports(tileCullCountWgsl) }),
        entryPoint: 'main',
      },
    }, p => { this.cullCountPipe = p; this.cullPipes = [p]; });
    this.cullReadsLines = this.cullBends = false; this.starBendBuf = this.starBendRows = null;

    const prefixScatterMod = device.createShaderModule({
      label: 'tile prefix scatter',
      code: resolveShaderImports(tilePrefixScatterWgsl),
    });
    compute('clearTilesPipe', {
      layout: 'auto',
      compute: { module: prefixScatterMod, entryPoint: 'clear_tiles' },
    }, p => { this.clearTilesPipe = p; });
    compute('prefixTilesPipe', {
      layout: 'auto',
      compute: { module: prefixScatterMod, entryPoint: 'prefix_sum_tiles' },
    }, p => { this.prefixTilesPipe = p; });
    compute('scatterTilesPipe', {
      layout: 'auto',
      compute: { module: prefixScatterMod, entryPoint: 'scatter_tiles' },
    }, p => { this.scatterTilesPipe = p; });

    const tiles = device.createShaderModule({ label: 'tile raster', code: resolveShaderImports(tileRadiativeRasterWgsl) });
    compute('shortSortPipe', {
      layout: 'auto', compute: { module: tiles, entryPoint: 'sort_short' },
    }, p => { this.shortSortPipe = p; });
    compute('sortTilesPipe', {
      layout: 'auto',
      compute: { module: tiles, entryPoint: 'sort_tiles',
        constants: this.owner.compactSort ? {RUN_SIZE: SPILL_RUN_SIZE} : undefined },
    }, p => { this.sortTilesPipe = p; });
    compute('rasterTilesPipe', {
      layout: 'auto',
      compute: { module: tiles, entryPoint: 'main' },
    }, p => { this.rasterTilesPipe = p; });
    // WebKit (Safari 26-27, macOS and iOS) cannot specialise one shader module with two
    // values of the same override: after sort_tiles takes RUN_SIZE's default, a spill pipeline
    // from the same module fails with "createComputePipeline failed". A separate module avoids it.
    const spillTiles = device.createShaderModule({ label: 'tile spill', code: resolveShaderImports(tileRadiativeRasterWgsl) });
    compute('spillPipe', {
      layout: 'auto',
      compute: { module: spillTiles, entryPoint: 'spill_tiles', constants: { RUN_SIZE: this.owner.compactSort ? SPILL_RUN_SIZE / 2 : SPILL_RUN_SIZE } },
    }, p => { this.spillPipe = p; });

    const autoExpMod = device.createShaderModule({
      label: 'auto exposure',
      code: resolveShaderImports(autoExposureHistWgsl),
    });
    compute('autoExpHistPipe', {
      layout: 'auto',
      compute: { module: autoExpMod, entryPoint: 'build_lum_histogram' },
    }, p => { this.autoExpHistPipe = p; });
    compute('autoExpAdaptPipe', {
      layout: 'auto',
      compute: { module: autoExpMod, entryPoint: 'adapt_auto_exposure' },
    }, p => { this.autoExpAdaptPipe = p; });

    const skyMod = device.createShaderModule({ label: 'sky display', code: skyAndLensingShaderCode() });
    const sceneMod = device.createShaderModule({ label: 'scene tiles', code: resolveShaderImports(sceneTiles) });
    compute('scene tiles', {
      layout: 'auto', compute: { module: sceneMod, entryPoint: 'scene_tiles' },
    }, p => { this.sceneTilesPipe = p; });
    compute('field knots', {
      layout: 'auto', compute: { module: sceneMod, entryPoint: 'field_knots' },
    }, p => { this.fieldKnotsPipe = p; });
    compute('field tests', {
      layout: 'auto', compute: { module: sceneMod, entryPoint: 'field_tests' },
    }, p => { this.fieldTestsPipe = p; });
    compute('sky cells', {
      layout: 'auto', compute: { module: sceneMod, entryPoint: 'sky_cells_pass' },
    }, p => { this.skyCellsPipe = p; });
    this.skyCellsSampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    compute('detector cells', {
      layout: 'auto', compute: {module: skyMod, entryPoint: 'expose_cells'},
    }, p => { this.exposeCells = p; });
    this.skyShaderMod = skyMod;
    this.lookPass = new LookPass(device, () => resolveShaderImports(lookPassWgsl));
    const show = (name: string, entryPoint: string, set: (p: GPURenderPipeline) => void) => {
      made.push(renderPipeline(device, name, { layout: 'auto', vertex: { module: skyMod, entryPoint: 'vs_main' }, fragment: { module: skyMod, entryPoint, targets: [{ format: this.format }] } })
        .then(p => { if (lease.active) set(p); }));
    };
    show('skyDisplayPipe cells', 'fs_cells', p => { this.displayCells = p; });
    show('skyDisplayPipe', 'fs_display', p => { this.skyDisplayPipe = p; });
    // The default look, as a rule.
    made.push(this.lookPass.ready());

    this.obsBuf = device.createBuffer({
      label: 'observation',
      size: this.obsBytes.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    this.fieldKey = '';
    this.localKey = '';
    this.coneKey = '';
    this.fieldBuffer = device.createBuffer({
      label: 'field stars',
      size: fieldBytes + localBytes + CONE_FIRST,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    this.skyExtraBuf = device.createBuffer({
      label: 'sky',
      size: 144,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.volUniformBuf = device.createBuffer({
      label: 'volume settings',
      size: VOLUMETRIC_UNIFORM_FLOATS * 4,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.camOpticsUniformBuf = device.createBuffer({
      label: 'camera optics',
      size: this.camOpticsF32.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.autoExpUniformBuf = device.createBuffer({
      label: 'exposure settings',
      size: this.autoExpUniF32.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.autoExpHistBuf = device.createBuffer({
      label: 'exposure histogram',
      // Pattern counts, surface brightness counts, within-bin flux sums and the light of a world.
      size: AUTO_EXPOSURE_HIST_BINS * 4 * Uint32Array.BYTES_PER_ELEMENT,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
    });
    this.autoExpStateBuf = device.createBuffer({
      label: 'exposure',
      // In use, last reading, that reading's bins, the share of starlight, the share and level of a world's look, and the light a film exposes for, each in use and read: see auto-exposure-hist.wgsl.
      size: 4 * (24 + 2 * AUTO_EXPOSURE_HIST_BINS),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    device.queue.writeBuffer(this.autoExpStateBuf, 0, new Float32Array([1.0, 1.0, 0.24, 0.0]));
    this.bandLutBuf = device.createBuffer({
      label: 'band table',
      // Up to three survey terms plus the optional Balmer line.
      // [galaxy][filter layer], the layer numbers, then the line rows of stored flows.
      size: FLOW_LINES_AT + FLOW_LINE_VEC4S * 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    this.lodUniformBuf = device.createBuffer({
      label: 'spawn settings',
      size: MAX_LOD_PASSES * 256,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.spawnQueueBuf = device.createBuffer({
      label: 'spawn queue',
      size: Math.max(1024, this.hierarchy.maxSpawnsPerFrame) * 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    // Spill workers, then the compact sort grid written by the prefix pass.
    this.spillDispatch = device.createBuffer({
      label: 'spill dispatch',
      size: 24,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT,
    });
    this.tileEntriesBuf = device.createBuffer({
      label: 'tile lists',
      size: this.maxTilePairs * TILE_ENTRY_BYTES,
      usage: GPUBufferUsage.STORAGE,
    });
    if (this.hasTimestampQuery) {
      this.tsQuerySet = device.createQuerySet({
        type: 'timestamp',
        count: TIMESTAMP_QUERY_COUNT,
      });
      this.tsResolveBuf = device.createBuffer({
        label: 'timestamps',
        size: TIMESTAMP_STRIDE_BYTES,
        usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
      });
      this.tsRingReadBufs = [];
      this.tsRingBusy = [];
      for (let r = 0; r < TIMESTAMP_RING_SIZE; r++) {
        this.tsRingReadBufs.push(
          device.createBuffer({
            label: 'timestamps, read',
            size: TIMESTAMP_STRIDE_BYTES,
            usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
          }),
        );
        this.tsRingBusy.push(false);
      }
      this.tsRingIndex = 0;
    }

    this.invalidateBindGroups();
    return made;
  }

  /** Corrections of splats: only fixtures have any. Else one of zero stands for all (tile-cull-count.wgsl). */
  private residuals(slots: number): GPUBuffer {
    return this.device!.createBuffer({ label: 'splat residuals', size: slots * SPLAT_RESIDUAL_FLOATS * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  }

  /** What the splats of one picture are worked out into: room for those that are drawn, not for all there may be (128 bytes each). */
  private ensureProjected(active: number): void {
    const device = this.device!, dust = this.dustVolume;
    if (this.projectedSlots && this.projectedSlots >= active) return;
    const slots = this.projectedSlots = Math.max(4096, Math.min(this.allocatedSplatSlots, Math.ceil(1.25 * active / 16384) * 16384));
    retire(device, this.projPrimsBuf, this.tileBoundsBuf);
    this.projPrimsBuf = device.createBuffer({ label: 'splats on the picture', size: slots * TILE_PROJECTED_PRIM_FLOATS * 4, usage: GPUBufferUsage.STORAGE });
    this.tileBoundsBuf = device.createBuffer({ label: 'splat bounds', size: slots * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    dust.ensureEmit(slots);
    this.invalidateBindGroups();
  }
  private projectedSlots = 0;

  private ensureSplatBuffers(totalSlots: number): void {
    if (!this.device) return;
    if (this.splatsBuf && this.allocatedSplatSlots >= totalSlots) return;
    const cap = Math.max(totalSlots, 4096);
    checkPrimitiveCapacity(cap, this.device.limits);
    // A single tile can contain every slot. Its two slices are smaller than
    // the projected binding already checked above (8 versus 80 bytes per slot).
    const spillBytes = 2 * cap * TILE_ENTRY_BYTES;
    if (this.tileEntriesBuf!.size < spillBytes) {
      if (this.mobile) this.telescope?.releaseTransfer();
      this.tileEntriesBuf!.destroy();
      this.tileEntriesBuf = this.device.createBuffer({
        label: 'tile lists',
        size: spillBytes,
        usage: GPUBufferUsage.STORAGE,
      });
    }
    this.splatsBuf?.destroy();
    this.residualsBuf?.destroy();
    this.lodWeightsBuf?.destroy();

    this.splatsBuf = this.device.createBuffer({
      label: 'splats',
      size: cap * RADIATIVE_SPLAT_3D_FLOATS * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.residualsBuf = this.residuals(1);
    this.lodWeightsBuf = this.device.createBuffer({
      label: 'splat weights',
      size: cap * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.lodWeightsCpu = new Float32Array(new ArrayBuffer(cap * 4));
    this.allocatedSplatSlots = cap;
    this.projectedSlots = 0;
    this.ensureProjected(0);
    this.residualsDirtyFromFixture = false;
    this.invalidateBindGroups();
  }

  // The raster's light and dust column a pixel: two words on frames whose planes are packed, else four floats (always for a readback). A buffer of its own, also where the raster
  // is dead before the telescope writes: the display cannot tell these words from an image, so they must never lie where it looks for one.
  private ensureEmission(packed: boolean) {
    const { width, height } = this.telescope!, size = Math.max(Math.ceil(width / 16) * 16 * height, 65536) * (packed ? 8 : 16);
    if (this.fgEmissionBuf?.size === size) return;
    this.fgEmissionBuf?.destroy();
    this.fgEmissionBuf = this.device!.createBuffer({ label: 'raster', size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    this.invalidateBindGroups();
  }

  // Detector cells wider than two pixels, at four floats each.
  private ensureCells(count: number) {
    const dev = this.device!, size = 16 * count;
    if (!this.cellPlane || this.cellPlane.size < size || this.cellPlane.size > 4 * size) {
      retire(dev, this.cellPlane);
      this.cellPlane = dev.createBuffer({ label: 'sky cells, plane', size: Math.ceil(1.25 * size / 16) * 16, usage: GPUBufferUsage.STORAGE });
      this.cellWrite = this.cellRead = undefined;
    }
    if (this.cellWrite) return;
    const cells = { buffer: this.cellPlane };
    this.cellWrite = dev.createBindGroup({
      layout: this.exposeCells.getBindGroupLayout(0),
      entries: [...this.outputEntries(), { binding: 19, resource: cells }],
    });
    this.cellRead = dev.createBindGroup({
      layout: this.displayCells.getBindGroupLayout(0),
      entries: [...this.outputEntries(), ...this.lookEntries, ...this.displayLuts[this.gamut], { binding: 20, resource: cells }],
    });
  }

  // What every pass after the telescope reads.
  private outputEntries(): GPUBindGroupEntry[] {
    return [
      { binding: 0, resource: { buffer: this.obsBuf! } },
      { binding: 1, resource: { buffer: this.skyExtraBuf! } },
      { binding: 12, resource: { buffer: this.telescope!.result } },
      { binding: 14, resource: { buffer: this.autoExpStateBuf! } },
      { binding: 15, resource: { buffer: this.camOpticsUniformBuf! } },
    ];
  }

  private ensureViewportBuffers(width: number, height: number, overdraw = false, display = false): {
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
        this.skyCells?.destroy();
        this.skyCells = this.device.createTexture({ label: 'sky cells', size: [Math.ceil(width / 2), Math.ceil(height / 2)], format: 'rgba16float',
          usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
        this.fieldPrepared?.destroy();
        this.fieldPrepared = this.device.createBuffer({ label: 'field prepared', usage: GPUBufferUsage.STORAGE,
          size: 16 * (6 * 16384 + Math.ceil(width / 16) * Math.ceil(height / 16)) }); // field-tiles.wgsl: knots, then tiles
        this.telescope = new TelescopePass(this.device, width, height, this.lease,
          this.mobile ? () => this.tileEntriesBuf! : undefined);
        this.telescope.onRefused = why => this.owner.faults.say(why);
        this.telescope.onPlan = () => {
          // A stationary, frozen-noise frame can otherwise take the detector
          // shortcut forever. Re-enter prepare to install the worker result
          // (or build synchronously after a worker failure).
          this.renew();
        };
        changed = true;
      }
      if (!this.tileCountsBuf || this.allocatedTiles < numTiles) {
        const capTiles = Math.max(numTiles, 1024);
        this.tileCountsBuf?.destroy();
        this.tileOffsetsBuf?.destroy();
        this.tileCursorsBuf?.destroy();

        this.tileCountsBuf = this.device.createBuffer({
          label: 'tile counts',
          // One allocation counter and a bounded cache of separable
          // Gaussian weights. The leading diagnostic counts are unchanged.
          size: capTiles * 8 + 4 + (1 << 21),
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
        });
        // Offsets, then the ids and count of tiles the sort pass visits.
        this.tileOffsetsBuf = this.device.createBuffer({
          label: 'tile offsets',
          size: capTiles * 8 + 16,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
        });
        this.tileCursorsBuf = this.device.createBuffer({
          label: 'tile cursors',
          size: capTiles * 4,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
        });
        this.allocatedTiles = capTiles;
        changed = true;
      }

      if (!display) this.ensureEmission(false);
      // Only debug mode 5 writes or reads the overdraw plane.
      const bytes = overdraw ? numPixels * 16 : 16;
      if (this.fgTransBuf?.size !== bytes) {
        this.fgTransBuf?.destroy();
        this.fgTransBuf = this.device.createBuffer({ label: 'raster, through',size: bytes, usage: GPUBufferUsage.STORAGE});
        changed = true;
      }

      if (this.dustVolume.ensureHalf(halfW, halfH)) changed = true;
      if (this.body.size(width, height)) changed = true;
      if (changed) {
        this.invalidateBindGroups();
      }
    }

    return { tilesX, tilesY, numTiles, halfW, halfH };
  }

  /** The sources in the cone of view, behind the field's own tables: as much room as they have needed, up to coneBytes. */
  private writeCone(data: ArrayBufferView<ArrayBuffer>): void {
    const { device } = this, at = fieldBytes + localBytes;
    if (at + data.byteLength > this.fieldBuffer.size) {
      const old = this.fieldBuffer, size = Math.min(coneBytes, Math.max(data.byteLength, Math.ceil(1.5 * data.byteLength / 65536) * 65536)), enc = device!.createCommandEncoder({ label: 'field stars' });
      this.fieldBuffer = device!.createBuffer({ label: 'field stars', size: at + size, usage: old.usage });
      enc.copyBufferToBuffer(old, 0, this.fieldBuffer, 0, at);
      device!.queue.submit([enc.finish()]);
      retire(device!, old);
      this.invalidateBindGroups();
    }
    device!.queue.writeBuffer(this.fieldBuffer, at, data);
  }

  private ensureBindGroups(): void {
    const dev = this.device;
    if (!dev || this.rasterBg && this.boundResult === this.telescope!.result) return;
    this.boundResult = this.telescope!.result;
    this.average?.unbind();
    this.opticalFrame = null;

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
        { binding: 8, resource: { buffer: this.dustVolume.dustEmit! } },
        { binding: 9, resource: { buffer: this.camOpticsUniformBuf! } },
        ...this.cullBends ? [{ binding: STAR_BEND_BINDING, resource: { buffer: this.starBendBuf! } }] : [],
      ],
    });
    this.dustVolume.bind(this.obsBuf!, this.volUniformBuf!, this.splatsBuf!, this.residualsBuf!, this.lodWeightsBuf!,
      this.turb3dView!, this.turb3dSampler!);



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
        { binding: 2, resource: { buffer: this.tileCountsBuf! } },
        { binding: 8, resource: { buffer: this.projPrimsBuf! } },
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
      const buffer = dev.createBuffer({ label: 'filter layer',size: 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
      dev.queue.writeBuffer(buffer, 0, Uint32Array.of(this.rowOffsets.length * TILE_ROWS));
      this.rowOffsets.push(buffer);
    }
    const bindBands = (pipe: GPUComputePipeline, entries: GPUBindGroupEntry[]) =>
      this.rowOffsets.slice(0, bands).map(buffer => dev.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [...entries, {binding: 12, resource: {buffer}}],
      }));
    this.shortSortBg = dev.createBindGroup({
      layout: this.shortSortPipe.getBindGroupLayout(0),
      entries: [...sortEntries, bounds],
    });
    this.sortBg = dev.createBindGroup({
      layout: this.sortTilesPipe!.getBindGroupLayout(0),
      entries: [...sortEntries, bounds],
    });

    const rasterEntries = [
      ...sortEntries,
      { binding: 1, resource: { buffer: this.projPrimsBuf! } },
      { binding: 5, resource: { buffer: this.fgEmissionBuf! } },
      { binding: 6, resource: { buffer: this.fgTransBuf! } },
      { binding: 8, resource: { buffer: this.tileCountsBuf! } },
      ...this.dustVolume.rasterEntries(),
      { binding: 22, resource: this.items.layer.through.createView() },
      { binding: 23, resource: this.items.layer.dist.createView() },
    ];
    this.rasterBg = bindBands(this.rasterTilesPipe!, rasterEntries);
    this.spillBg = dev.createBindGroup({
      layout: this.spillPipe!.getBindGroupLayout(0),
      entries: [...rasterEntries, bounds],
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
    this.telescope!.bindMeter(this.obsBuf!, this.autoExpUniformBuf!, this.autoExpHistBuf!);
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
      { binding: 12, resource: { buffer: this.telescope!.result } },
      { binding: 14, resource: { buffer: this.autoExpStateBuf! } },
      { binding: 15, resource: { buffer: this.camOpticsUniformBuf! } },
      { binding: 27, resource: this.items.layer.light.createView() },
      { binding: 28, resource: this.items.layer.through.createView() },
      { binding: 29, resource: this.body.front.createView() },
      { binding: 30, resource: this.firstLights.view },
    ];

    const outputEntries = this.outputEntries();
    const lookEntries = this.lookEntries = this.lookPass.bind(this.obsBuf!, this.telescope!.result, this.autoExpStateBuf!);
    this.opticsEntries = [...outputEntries, ...lookEntries, ...this.displayLuts[this.gamut]];
    this.opticsBg = null;
    this.skyDisplayBg = dev.createBindGroup({
      layout: this.skyDisplayPipe!.getBindGroupLayout(0),
      entries: [...outputEntries, ...lookEntries, ...this.displayLuts[this.gamut]],
    });

    // Only the attachment changes between frames. Rebuild with the bindings
    // on a resize, output format change or device replacement.
    const bundle = dev.createRenderBundleEncoder({ colorFormats: [this.format] });
    bundle.setPipeline(this.skyDisplayPipe!);
    bundle.setBindGroup(0, this.skyDisplayBg);
    bundle.draw(3);
    this.displayBundle = bundle.finish();

    this.cellWrite = this.cellRead = undefined;
    this.linearEntries = skyEntries.filter(({ binding }) => binding !== 14);
    this.skyLinearBg = null;
    this.sceneTilesBg = dev.createBindGroup({
      layout: this.sceneTilesPipe.getBindGroupLayout(0),
      entries: [...skyEntries.filter(({ binding }) => binding !== 14),
        { binding: 16, resource: { buffer: this.telescope!.input } },
        this.dustVolume.rasterEntries()[2]!,
        { binding: 22, resource: { buffer: this.tileCursorsBuf! } },
        { binding: 24, resource: this.skyCells!.createView() },
        { binding: 26, resource: { buffer: this.fieldPrepared! } },
        { binding: 25, resource: this.skyCellsSampler }],
    });
    this.skyCellsBg = dev.createBindGroup({
      layout: this.skyCellsPipe.getBindGroupLayout(0),
      entries: [...skyEntries.filter(({ binding }) => [0, 1, 4, 6, 7].includes(binding)),
        { binding: 23, resource: this.skyCells!.createView() },
        { binding: 26, resource: { buffer: this.fieldPrepared! } }],
    });
    const prepared = (pipe: GPUComputePipeline) => dev.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [...skyEntries.filter(({ binding }) => [0, 1, 4].includes(binding)),
        { binding: 27, resource: { buffer: this.fieldPrepared! } }],
    });
    this.fieldKnotsBg = prepared(this.fieldKnotsPipe);
    this.fieldTestsBg = prepared(this.fieldTestsPipe);
  }

  // The cluster and field catalogues start immediately after the dynamic
  // stars. Shrinking needs no clear. Regrowth writes over any reused slots.
  private uploadDynamicSuffix(start: number, stats: CameraStarfieldStats) {
    if (stats.splatsChanged === false) return;
    const first = stats.unchangedPrefix ?? 0;
    const count = stats.dynamicPrimCount - first;
    if (count > 0) this.device!.queue.writeBuffer(
      this.splatsBuf!, (start + first) * RADIATIVE_SPLAT_3D_BYTES,
      this.dynamicStarsCpu.buffer, first * RADIATIVE_SPLAT_3D_BYTES, count * RADIATIVE_SPLAT_3D_BYTES,
    );
  }

  private weightBuffer?: GPUBuffer;

  private uploadPopulationWeights(first: number, end: number, members = 0) {
    const weights = this.populationWeights.compute(this.currentData!.resolvedStarLum1e6LsunR,
      this.residentStars!, this.dynamicStarsCpu, this.lodWeightsCpu, first, end, members);
    this.clusters.writeWeights(weights, end);
    this.pointWeights = weights;
    const dirty = this.dustVolume.noteLodWeights(weights, weights.length);
    const same = this.weightBuffer === this.lodWeightsBuf;
    const lo = same ? dirty.first : 0, hi = same ? dirty.end : weights.length;
    if (lo < hi) this.device!.queue.writeBuffer(this.lodWeightsBuf!, lo * 4,
      weights.buffer as ArrayBuffer, lo * 4, (hi - lo) * 4);
    this.weightBuffer = this.lodWeightsBuf!;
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
  ): number {
    if (!this.device || !this.obsBuf || !this.bandLutBuf || !this.skyExtraBuf || !this.volUniformBuf) {
      return activeSlots;
    }

    // Offscreen renders also reuse the optical buffers and uniforms.
    this.opticalFrame = null;
    this.filmSceneKey = undefined;
    // Legacy transport probes integrate the expectation. Stellar fixtures
    // have no separate bright-star catalogue.
    const resolved = fixture === 'physical' ? 1 :
      fixture === 'stellar' || !this.currentData || !params.intrinsicLum1e6LsunR ? 0 :
        resolvedStarFracOf(params, this.currentData.structureCtx);
    // The frozen PyTorch transport twin uses the original FSPS tables.
    // Physical and stellar observations still use the live continuum.
    const lineOnly = obs.presentMode === 2 && (linearStage === 'lineHa' || linearStage === 'lineHaObserved');
    // Physical inputs only: display gain and stretch never rebuild the
    // tables, so they never re-deposit the dust volume (its depKey).
    const redshifts = galaxyRedshifts(params, obs).slice(0, MAX_SYSTEMS);
    const studied = params.study !== undefined && isStudy(params.study) ? this.dustVolume.studyBuilt ?? studyBuild(params.study) : null;
    const lutKey = `${studied ? `${params.study}:` : ''}${fixture}:${lineOnly ? 'lineHa' : ''}:${resolved}:${transportKey(obs)}:${redshifts}`;
    if (lutKey !== this.lastLutKey || !this.cachedLut) {
      const compile = (o: ObsState) => {
        const lut = lineOnly ? compileLineTapLut(o) : compileBandLut(o, fixture === 'raw');
        const supplements = o.filmDevice && o.filmDevice !== 'telescope' ? [] : displaySupplements(o);
        const tables = [stellarGpuTable(lut.lut, resolved), ...supplements.map((layer) => layer.lut)];
        if (tables.length > 4) throw new RangeError('Too many simultaneous display filters');
        for (const table of tables) this.owner.sanitise(table);
        const { albedo, g } = bandScattering(o);
        // A filter layer's own table has no split by ion: all its line light counts as hydrogen's.
        const nebula = tables.map((table, i) => {
          if (!i && !lineOnly && fixture !== 'raw') return nebularGroupLight(o);
          const { gas, stars } = youngLight(table);
          // The last number says which band table these rows belong to (l_block).
          return Float32Array.of(0, 0, 0, 0, ...gas, 0, 0, 0, 0, 0, ...stars, i);
        });
        const seen = studied && studyLight(studied.channels, () => [(lineOnly ? compileLineTapLut(o) : compileBandLut(o)).lut, ...(o.filmDevice && o.filmDevice !== 'telescope' ? [] : displaySupplements(o).map(l => l.lut))]);
        return { lut, supplements, bands: { ...seen && { study: seen }, k: lut.kExt, albedo, g, hydrogenLine: lineOnly ? [0, 0, 0] : hydrogenLineFlux(o), tables, nebula } };
      };
      // One set a redshift; the first galaxy's also serves the passes that know only one (the points, the sky and the stretch).
      const sets = new Map<number, ReturnType<typeof compile>>();
      for (const z of redshifts) if (!sets.has(z)) sets.set(z, compile(lineOnly && z !== obs.redshiftZ
        ? { ...observationAt(obs, z), bandWavelengthsUm: lineTapWavelengthsUm(z) } : observationAt(obs, z)));
      const galaxies = redshifts.map((z) => sets.get(z)!), first = galaxies[0]!;
      this.cachedLut = first.lut;
      this.supplements = first.supplements;
      this.bandTables = first.bands.tables;
      for (let s = 0; s < MAX_SYSTEMS; s++) (galaxies[s] ?? galaxies.at(-1)!).bands.tables.forEach((table, i) =>
        this.device!.queue.writeBuffer(this.bandLutBuf!, (4 * s + i) * table.byteLength, table as Float32Array<ArrayBuffer>));
      this.dustVolume.setLuts(galaxies.map((g) => g.bands), lutKey, galaxies.some((g) => drawsClearGas(obs, g.lut.kExt)) ? 1 : 0);
      this.device.queue.writeBuffer(
        this.bandLutBuf,
        MAX_SYSTEMS * 4 * BAND_LUT_TOTAL_VEC4S * 16,
        Float32Array.of(0, 1, 2, 3),
      );
      this.flowRowsFor = '';
      this.lastLutKey = lutKey;
    }
    if (this.flowSpecs.length && !fixture && this.flowRowsFor !== lutKey) {
      this.device.queue.writeBuffer(this.bandLutBuf, FLOW_LINES_AT, flowLineRows(obs, lineOnly));
      this.flowRowsFor = lutKey;
    }
    // The stretch is read from the observation every frame.
    const compiledLut = { ...this.cachedLut, ...displayStretch(obs) };
    this.dustVolume.lutKey = this.lastLutKey;
    const rCam = cameraRotationMatrix(camera);
    const focalPx = cameraFocalPx(camera);
    const {origin:refOrig,eye:position,shift} = cameraFrame(camera);
    const scalePx = focalPx/Math.max(shift,1e-6);
    const nearClip = Math.max(camera.nearClip ?? 0.012, this.flowSpecs.length ? 1e-7 : 1.5e-4);

    const effCamera = camera;

    const lensSky = compileLensAndSkyUniforms(params, effCamera, obs, showCritCaustics);

    if (obs.presentMode === 1) {
      const bands = resolveBandWavelengthsUm({ ...obs, presentMode: 2 });
      lensSky.extraUniformF32[12] = bands[1];
      lensSky.extraUniformF32.set(bands, 16);
    }
    // The catalogue as the sky (universe/sky.ts, docs/ports/port-universe.md): its own lists in the same buffers.
    const universe = obs.enableDeepField !== false && !fixture ? this.owner.universe : null;
    if (universe) { lensSky.extraUniformF32[13] = universe.density; lensSky.extraUniformF32[24] = 0; }
    const fieldIds = obs.surveyPreset === 'custom_lambda' ? [] : obs.bandIds;
    const fieldWaves = Array.from(lensSky.extraUniformF32.slice(16, 19));
    const scale = galaxyScale(params);
    // Distant source colours depend only on the passbands. Local
    // neighbours also depend on the scene scale, redshift and seed.
    const fieldKey = [...fieldIds, ...fieldWaves].join('/');
    if (this.fieldKey !== fieldKey) {
      const table = fieldTable(fieldIds, fieldWaves);
      this.device.queue.writeBuffer(this.fieldBuffer, 0, table);
      this.fieldMeans = { wide: [...table.slice(12, 15)], set: '' };
      this.fieldKey = fieldKey;
    }
    // With the dark matter view on, the sky also shows the galaxies of its surroundings.
    const around = obs.darkMatter ? `${obs.darkMatterPlace ?? 'field'}/${darkSettings(obs).web}` : '';
    const localKey = [params.seed, scale, obs.redshiftZ, fieldKey, around, ...(universe ? ['catalogue'] : [])].join('/');
    if (this.localKey !== localKey) {
      this.device.queue.writeBuffer(this.fieldBuffer, fieldBytes,
        localTable(params.seed, scale, obs.redshiftZ, fieldIds, fieldWaves,
          universe ? [] : around ? surroundingGalaxies(params.seed>>>0, obs.darkMatterPlace, darkSettings(obs).web) : undefined));
      this.localKey = localKey;
    }
    if (universe) {
      const sky = universe.sky({ width: camera.width, height: camera.height, focal: focalPx, rotation: rCam, position, unitKpc: scale * (1 + obs.redshiftZ) }, fieldWaves, (fieldBytes + localBytes) / 16);
      if (this.fieldMeans.set !== sky.mean.join()) {
        this.device.queue.writeBuffer(this.fieldBuffer, 48, Float32Array.from(sky.mean));
        this.fieldMeans.set = sky.mean.join();
      }
      if (this.coneKey !== sky.key) {
        this.writeCone(sky.data);
        this.coneKey = sky.key;
      }
    } else if (obs.enableDeepField !== false) {
      const eye = position.map(v=>v*scale*.001*(1+obs.redshiftZ));
      const density = Math.min(2.5, Math.max(0,obs.deepFieldDensity ?? .35))/.35;
      const {width,height} = camera;
      const seed = params.seed;
      const key = [width,height,focalPx,...rCam,...eye,density,seed].join('/');
      const mean = this.fieldMeans.wide;
      if (this.fieldMeans.set !== mean.join()) {
        this.device.queue.writeBuffer(this.fieldBuffer, 48, Float32Array.from(mean));
        this.fieldMeans.set = mean.join();
      }
      if (key !== this.coneKey) {
        this.writeCone(projectCone({width,height,focal:focalPx,rotation:rCam,eye,density,seed}));
        this.coneKey = key;
      }
    }
    // Borrow the result buffer only before the Ideal direct convolution.
    // Survey FFTs can amplify compute/fragment rounding into a detector
    // code change, and multi-filter draws accumulate in this buffer.
    const grid = renderGrid(params, camera, obs);
    const instrument = resolveCameraPresetForState(obs.cameraPreset, obs.viewSurveyMode,
      obs.surveyPreset, undefined, obs.telescopeOptics);
    const device = PHYSICAL_CAMERA_PRESETS[instrument];
    const virtual = !!device.virtualCamera;
    if (observingSite(obs.observerLocation, virtual, camera) === 'in_situ') lensSky.extraUniformF32[25] = 0;
    lensSky.extraUniformF32[33] = Number(device.detectorType === 'ccd' &&
      device.seeingFwhmArcsec === 0 && obs.exposureProgram === 'Auto');
    this.tileField = allowTiles && obs.presentMode === 1 && !obs.shaderDebugMode && virtual &&
      lensSky.lensCfg0[0]! < .5 && lensSky.skyCfg[0]! > .5 && lensSky.extraUniformF32[13]! > .0001 &&
      grid.pixelScaleArcsec < .35;
    lensSky.extraUniformF32[26] = Number(this.tileField);
    // Channels where the background galaxies and stars have no model: hide
    // them there instead of holding their last known colour.
    lensSky.extraUniformF32[34] = obs.surveyPreset !== 'custom_lambda' || universe ? 0 :
      fieldWaves.reduce((m, um, c) => m + (um < SKY_MODEL_UM[0] || um > SKY_MODEL_UM[1] ? 1 << c : 0), 0);
    this.device.queue.writeBuffer(this.skyExtraBuf, 0, lensSky.extraUniformF32);
    this.followFirstLight(obs, camera, fieldWaves, rCam, focalPx, position, !!fixture, scale);

    this.updateCameraOpticsAndAutoExposure(effCamera, obs, compiledLut.displayGain, params, linearStage === 'calibrated');
    // The stars drawn one by one come before the march's uniforms: it leaves their light out.
    const points = !!this.currentData && !fixture && !(obs.presentMode === 1 && obs.shaderDebugMode);
    if (points) {
      const r = cameraRotationMatrix(camera), co = this.camOpticsF32;
      this.nearGroups.copies = readsSky(this.body.scene?.bent);
      this.nearGroups.update({ eye: cameraEye(camera), ahead: [-r[6]!, -r[7]!, -r[8]!], half: this.nearGroups.copies ? Math.PI : Math.atan(.5 * Math.hypot(camera.width, camera.height) / cameraFocalPx(camera)) + (this.body.starBend?.past ?? 0),
        limit: pictureLimit(grid.solidAngleArcsec2, detectionLimit(co, Math.max(4, co[1]! ** 2 / grid.solidAngleArcsec2))) }, !this.deferOptics);
    }
    else this.nearGroups.pending = false;
    if (this.nearGroups.keep) this.dustVolume.near = this.nearGroups.keep;
    this.dustVolume.nearReach = points ? this.nearGroups.inverseReach : 0;
    if (this.dustVolume.nearReach) this.dustVolume.nearDrawn = this.nearGroups.drawn(this.bandTables, this.cachedLut!.kExt, lutKey);
    this.dustVolume.nearKey = this.nearGroups.key;
    if (fixture) {
      // Fixture coordinates are literal. Never inherit the active galaxy's
      // spiral, local ISM, or population reduction.
      const vol = this.zeroVolUniform.slice();
      vol[15] = .2;
      vol[20] = .6;
      this.device.queue.writeBuffer(this.volUniformBuf, 0, vol);
      this.dustVolumeVol = vol;
      if (this.dustVolume.writeUniforms(this.device.queue, effCamera, vol, true)) this.invalidateBindGroups();
    } else if (this.currentData) {
      const volBytes = this.volCompiler.compile(
        params,
        this.currentData.structureCtx,
        effCamera,
        obs,
      );
      this.device.queue.writeBuffer(this.volUniformBuf, 0, volBytes);
      this.dustVolumeVol = volBytes;
      // The brick tree's scene: what its build reads (gas per galaxy, the
      // halo floats, the ISM), not the lighting sliders.
      const data = this.currentData;
      const vol = vtSceneVolume(volBytes, params.dust);
      const halo = [3, 24, 25, 26, 27, 35, 36, 37, 38, 39].map(i => vol[i]);
      const shells = params.study !== undefined && isShellStudy(params.study) ? shellStudy(params.study, 1000 * galaxyScale(params)) : undefined;
      this.dustVolume.setScene({
        key: `${this.lastModelKey}|${halo}|${params.alfvenMach},${params.drivingB},${params.localIsm},${params.localBubble},${params.softHaloEdge}${shells ? `|${params.study}` : ''}`,
        catalogue: data, ...shells && { shells },
        galaxies: data.galaxies ?? [{ ctx: data.structureCtx, place: VT_IDENTITY }],
        kpcPerUnit: galaxyScale(params), vol, ism: params,
      });
      if (this.dustVolume.writeUniforms(this.device.queue, effCamera,
        new Float32Array(volBytes.buffer, volBytes.byteOffset, 24), true, this.currentData.structureCtx)) this.invalidateBindGroups();
    } else {
      this.device.queue.writeBuffer(this.volUniformBuf, 0, this.zeroVolUniform);
      this.dustVolumeVol = null;
      if (this.dustVolume.writeUniforms(this.device.queue, effCamera, new Float32Array(24), false)) this.invalidateBindGroups();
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
    // The first galaxy's opacity, for the passes that read one depth of dust a pixel: points, telescope and sky.
    // Goes with composition galaxy by galaxy (universe plan, step U4).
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
    this.membersAt = activeSlots;
    if (this.clusters.sources.length) {
      const co = this.camOpticsF32;
      const beam = Math.max(4, co[1]! ** 2 / grid.solidAngleArcsec2);
      this.clusters.update(camera, params.seed, detectionLimit(co, beam), scale * (1 + obs.redshiftZ)**2, beam,
        {co, area: grid.solidAngleArcsec2});
      const stars = this.clusters.members;
      // Cluster members already passed the detector test. Their parent
      // retains the complement in the volume, outside the field-star LF.
      if (fixture) {
        this.clusters.writeWeights(this.lodWeightsCpu, activeSlots);
        this.device.queue.writeBuffer(this.lodWeightsBuf!, 0, this.lodWeightsCpu.buffer, 0, (activeSlots + stars.count) * 4);
      } else {
        this.uploadPopulationWeights(this.currentData!.count + this.hierarchy.childPoolCapacity, activeSlots, stars.count);
      }
      this.clusters.upload(this.device.queue, this.splatsBuf!, activeSlots);
      activeSlots += stars.count;
    }
    if (this.dustVolume.nearReach) {
      const n = this.nearGroups.upload(this.device, this.splatsBuf!, activeSlots, this.lodWeightsCpu);
      if (n) this.device.queue.writeBuffer(this.lodWeightsBuf!, activeSlots * 4, this.lodWeightsCpu.buffer, activeSlots * 4, n * 4);
      activeSlots += n;
    }
    // Append resolved field stars after the independently normalised
    // catalogue and King members. Only field continuum pays for these.
    f32[71] = 0;
    if (USE_GAS_FIELD && this.currentData && !fixture && obs.presentMode && !dbgMode) {
      const n = this.stellarField.upload(this.device, this.splatsBuf!, activeSlots,
        this.lodWeightsCpu, this.currentData, effCamera, resolved);
      if (n) {
        this.device.queue.writeBuffer(this.lodWeightsBuf!, activeSlots * 4, this.lodWeightsCpu.buffer,
          activeSlots * 4, n * 4);
        activeSlots += n;
        activeSlots += this.secondImages(n, activeSlots, effCamera, params);
      }
      f32[71] = 1 - this.stellarField.residual;
    }
    // Stored flows: their line packets and far points follow every other source.
    const flows = this.dustVolume.flows;
    flows.set(this.currentData && !fixture ? this.flowSpecs : [], galaxyScale(params));
    if (flows.active) {
      void this.dustVolume.prepareFlows();
      activeSlots += flows.upload(this.device.queue, this.splatsBuf!, this.lodWeightsBuf!, this.lodWeightsCpu, activeSlots, effCamera);
    }
    const between = !!universe?.empty;
    if (between !== this.betweenGalaxies) { this.betweenGalaxies = between; this.dustVolume.markInputsChanged(); }
    // Between galaxies nothing of the scene is drawn: no ray is marched and no point.
    if (between) activeSlots = 0;
    u32[60] = activeSlots >>> 0;
    u32[61] = params.seed >>> 0;
    u32[62] = obs.presentMode >>> 0;
    // The last word selects display debug output or the mode-2 readback stage.
    // Bit 8 turns off ray termination in the raster for `tauVColumn`.
    u32[63] = obs.presentMode === 2 ? LINEAR_TAPS[linearTapOf(linearStage)].stageWord |
      (linearStage === 'tauVColumn' ? 0x100 : 0) : dbgMode >>> 0;

    // Residues after rounding the pointing and camera basis to GPU precision.
    for (let i=0;i<3;i++) {
      f32[64+i] = refOrig[i]! - f32[15+4*i]!;
      f32[68+i] = rCam[i]! - f32[i]!;
      f32[72+i] = rCam[3+i]! - f32[4+i]!;
    }
    // Pixel integration contributes 1/12 px² in addition to the 1/4
    // px² assignment variance. Registered pupils and film already include
    // their instrument blur. For the virtual telescope assume 0.5 arcsec
    // RMS pointing jitter, with guiding limiting total RMS to two samples.
    const guiding = virtual && (!obs.filmDevice || obs.filmDevice === 'telescope')
      ? .5 / grid.pixelScaleArcsec : 0;
    // A stationary virtual display has no neighbouring foreground reads.
    // Linear taps, film, filter layers and diagnostics need the whole plane.
    f32[75] = Number(allowTiles && virtual && obs.presentMode === 1 && !dbgMode &&
      this.camOpticsF32[8] === 0 && this.camOpticsF32[9] === 0);
    f32[67] = Math.min(2, Math.hypot(.5, guiding));
    const flight = flightFrames(scale, this.body.scene ? systemFrames(this.body.scene) : undefined), widths = channelWidths(obs), bands = { channels: channelBands(obs), z: bandRedshift(obs), ...(widths ? { widths } : {}) };
    this.flight = flight;
    this.highM = obs.sense ? clearance(effCamera, flight) * flight.scene.unitPc / PC_PER_KM * 1e3 : 0;
    this.bendGalaxy(params, obs, effCamera, f32);
    this.body.hazeShadows = !!obs.hazeShadows;
    this.body.write(effCamera, flight, nearClip, grid.solidAngleArcsec2, bands, this.frameSeconds);
    this.items.carriedLight = obs.torch || this.flashS ? { torch: obs.torch, ...this.flashS && { flashS: this.flashS } } : null;
    if (this.items.write(effCamera, flight, bands, grid.solidAngleArcsec2 * (Math.PI / 648000) ** 2, this.frameSeconds)) this.invalidateBindGroups();
    this.bendStars(params);
    f32.set(this.body.cfg, 76);
    // The march counts depth from the camera's numeric origin.
    this.body.at[2]! -= shift;
    this.dustVolume.setHidden(between ? Float32Array.of(-1e6 * rCam[6]!, -1e6 * rCam[7]!, -1e6 * rCam[8]!, 1e-3, 0, 0, 0, 0) : this.body.hidden);
    this.owner.sanitise(f32.subarray(0, 60));
    this.owner.sanitise(f32.subarray(64));
    this.device.queue.writeBuffer(this.obsBuf, 0, this.obsBytes);
    this.dustVolume.farSky.on = !!obs.farSky;
    if (this.dustVolume.noteInputs(this.dustVolumeVol, this.obsF32, this.camOpticsF32, position, effCamera)) this.invalidateBindGroups();
    return activeSlots;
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
    const basePreset = atRotator(PHYSICAL_CAMERA_PRESETS[presetId], obs.rotatorDeg);
    const limits = exposureLimits(basePreset);
    const program = obs.exposureProgram;
    const survey = !limits.programmable && !!program;
    const manual = program === 'M';
    const effCamCfg: PhysicalCameraConfig = basePreset.virtualCamera
      ? idealCamera(basePreset, obs, renderGrid(params, camera, obs).pixelScaleArcsec, camera.focalLength_mm) : {
      ...basePreset,
      pulseFuv:obs.pulseFuv, pulseNuv:obs.pulseNuv,
      apertureDiameterM: obs.unlockOptics && obs.apertureDiameterM ? obs.apertureDiameterM : limits.eye ? Math.max(.002, Math.min(.007,obs.apertureDiameterM ?? .007))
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
    // A longer lens in place of its own opens as far.
    if (lens && effCamCfg.focalLengthM > TOO_SHORT * basePreset.focalLengthM) effCamCfg.apertureDiameterM *= effCamCfg.focalLengthM / basePreset.focalLengthM;
    if (limits.eye) {
      effCamCfg.stackCount = 1;
      effCamCfg.wavefrontRmsNm = ocularRmsNm(effCamCfg.apertureDiameterM);
      effCamCfg.finder = Math.max(1, computeCameraPixelScaleArcsec(effCamCfg) / renderGrid(params, camera, obs).pixelScaleArcsec);
    }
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
    // Combine diffraction and seeing in the significance aperture.
    co[1] = Math.hypot(.19 * 2.4 / effCamCfg.apertureDiameterM, effCamCfg.seeingFwhmArcsec);
    co[2] = effCamCfg.enableSaturationBleed && effCamCfg.detectorType === 'ccd' ? 1.0 : 0.0;
    // The saved cinematic_asinh ID predates the fitted display curves.
    const idealLook = presetId === 'ideal_space' && !obs.tonemapMode && this.encoding === 'sdr';
    // Cameras (Ideal, ALEXA) render through a camera tone curve; surveys
    // through their asinh stretch.
    co[3] = obs.tonemapMode === 'cinematic_asinh' ? 3 : idealLook ? 2 :
      Number(obs.tonemapMode ? obs.tonemapMode === 'filmic_aces' : !!basePreset.lens || !!basePreset.virtualCamera);
    co[36] = Number(this.gamut === 'display-p3');

    co[43] = survey ? 3 : !lens && program === 'Auto' ? 2 : Number(!!program);
    co[42] = manual && !survey ? -1 : Number(survey ? !manual : !!obs.surveyStretch && !program && !obs.autoExposure && !obs.tonemapMode);
    co[40] = fNumber;
    co[41] = effCamCfg.exposureTimeSec;
    co[5] = calibrated ? 1 : 0;
    // The ideal view at any wavelength has no beam or photon count of its
    // own: its optics are the ideal camera's in V.
    const idealView = idealSpectralView(obs, presetId);
    const balance = idealView && this.cachedLut ? channelExposure(this.cachedLut.lut, obs) : [1, 1, 1];
    co.set([...balance, Number(idealView)], 60);
    this.autoExpUniF32.set([...balance, Number(idealView)], 48);
    const bands = idealView ? IDEAL_VIEW_UM : resolveBandWavelengthsUm({...obs, presentMode: 2});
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
      // Rector et al. (2007): each layer is scaled to the frame's own range
      // before its stretch. The display shader divides by the metered white
      // level; the release fit keeps only the relative layer balance.
      const mean = release.balance.reduce((x,y)=>x+y,0)/3;
      co.set(release.balance.map(w=>w/mean*PRESS_STRETCH*(obs.displayGainMult ?? 1)),28);
      co[6] = release.longCompression;
      co[37] = release.saturation;
      co[38] = release.vis;
      co[39] = release.detail;
    }

    co[8] = mbDx;
    co[9] = mbDy;
    co[10] = trailSigmaPx(effCamCfg) * computeCameraPixelScaleArcsec(effCamCfg)
      / renderGrid(params,camera,obs).pixelScaleArcsec / (effCamCfg.finder ?? 1);
    co[11] = this.encoding === 'pq' ? 2 : Number(this.encoding === 'extended');

    co[13] = effCamCfg.detectorType === 'retina' ? 1.0 : 0.0;
    // An explicit scene bleed strength also applies to otherwise clean CCD presets.
    co[14] = effCamCfg.detectorType === 'ccd' ? 1 : 0;
    dev.queue.writeBuffer(this.camOpticsUniformBuf, 0, co);

    const aeOn = (!!program || Boolean(obs.autoExposure)) && (obs.presentMode === 1 || calibrated);
    this.lastAutoExpEnabled = aeOn;
    // Survey programs plan a fixed dose from the whole detector.
    const meterIdx = meterPattern(obs, survey);
    const ae = this.autoExpUniF32;
    ae[0] = aeOn ? 1.0 : 0.0;
    ae[1] = meterIdx;
    ae[4] = this.lightShare;
    ae[5] = renderGrid(params,camera,obs).solidAngleArcsec2;
    ae[2] = 0.48; // lowPercentile (clips void sky)
    ae[3] = 0.985; // highPercentile (clips individual bright foreground stars -> zero star-entry flicker!)

    // The disc fit already carries the exposure. Allow only modest
    // adaptation as empty sky enters the whole-frame trimmed log mean.
    ae[7] = idealLook ? 0.012 : 0.24;
    ae[8] = idealLook ? 0.94 : 0.20;
    ae[9] = idealLook ? 1.06 : 6.50;
    ae[10] = Math.max(obs.displayGainMult ?? 1.0, 0.05);
    ae[11] = baseDisplayGain * co[7]!;

    const seen = this.body.frame, kmPerUnit = galaxyScale(params)*1e3/PC_PER_KM;
    ae.set(subjectOf(camera, seen ? seen.order.map((s,i)=>({eyeKm: seen.eyeKm[i]!, radiusKm: s.radiusM/1e3, shines: s.albedo === undefined})) : [], kmPerUnit),12);
    if (program && aeOn) {
      ae[0] = {Auto:2, P:3, Av:4, Tv:5, M:6}[program];
      // A tracked ACS-length visit. Meter the sky-subtracted subject
      // for Ideal Auto. Keep the sky in the actual photon budget.
      const visit = !lens && program === 'Auto';
      // A body with a short longest time stands on a tripod and holds its shutter open, or has grey filters before the lens, as film cameras do.
      const stands = !!lens && program !== 'M' && !obs.filmHandHeld;
      ae[6] = visit || stands ? Math.max(1200, limits.max) : limits.max;
      ae[2] = lens ? lens.fNumberRange[0] : visit ? fNumber : .5*fNumber;
      ae[3] = lens ? lens.fNumberRange[1] : fNumber;
      ae[7] = obs.iso ?? lens?.exposureIndex ?? 100;
      ae[11] = stands ? 1e-12 : lens ? limits.min : .05;
      ae[8] = fNumber;
      ae[9] = effCamCfg.exposureTimeSec;
      ae[10] = visit ? 0 : co[21]! / co[17]! / renderGrid(params,camera,obs).solidAngleArcsec2;
      // Charge per unit surface brightness, in one detector sample.
      const area = renderGrid(params,camera,obs).solidAngleArcsec2;
      ae[16] = co[17]! * area * co[25]! / co[41]!;
      ae[17] = co[21]! / co[41]!;
      ae[18] = co[23]!**2;
      ae[27] = co[27]!;
      // Keep the one-visit XDF calibration at survey sampling.
      const inSpace = observingSite(obs.observerLocation, !!basePreset.virtualCamera, camera)==='in_situ';
      const stackLimit = lens ? limits.maxStack : (area>1 || inSpace) ? 64 : 1;
      ae[23] = program==='Auto' ? stackLimit : 1;
      ae[19] = 0;
      ae.set([...lens?.exposureIndexRange ?? [100,102400],0,0,0,0,0,Number(obs.meterByArea === false)],28);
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
    // Display black and white levels: quantiles of the frame and the
    // white margin above the upper one (one rule for every device).
    ae.set(displayLevels(obs),36);
    ae[39] = 4 * Math.ceil((camera.width - 1) / 4) * Math.ceil((camera.height - 1) / 4);
    const lit = { channels: channelBands(obs), z: bandRedshift(obs) }, own = sceneLevels(this.body.scene, obs.look, lit);
    ae.set(own ? [0, -1, own.white, own.stretch] : lookLevel(obs),40);
    ae.set(meterWeights(obs),44);
    const beside = this.beside(camera, obs, lit), focal = cameraFocalPx(camera);
    ae.set(worldMeter(this.body.scene, beside ?? lookIn(this.body.scene, obs, lit), lit, obs.displayGainMult ?? 1),52);
    ae[56] = beside && seen ? worldShare(seen.order.flatMap((s,i)=>s.albedo === undefined ? [] : [{eyeKm: seen.eyeKm[i]!, radiusKm: s.radiusM/1e3}]), Math.atan(Math.hypot(camera.width,camera.height)/2/focal), 2*Math.atan(camera.height/2/focal)) : 0;
    // A sun's face is 2^41 times the usual meter's scale. The ideal camera then has no shortest exposure either.
    ae.set(this.lit(camera, obs).meter, 60);
    ae[47] = Number(!!this.body.scene && !obs.exposeForGalaxy);
    if (ae[47] && ae[0] === 2 && !lens) ae[11] = 1e-12*Math.min(1, fNumber**2);
    dev.queue.writeBuffer(this.autoExpUniformBuf, 0, ae);
  }

  /** What a sun lights, for the meter and for the display (body/develop.ts). */
  private lit(camera: CameraState, obs: ObsState) { return litUse(this.body.scene, this.body.frame, camera, obs); }

  /** The look of worlds beside one for galaxies. Not where the visitor has asked for the exposure or the film of what a sun lights: these stand in its place. */
  private beside(camera: CameraState, obs: ObsState, bands: Parameters<typeof besideLook>[2]) { return this.lit(camera, obs) === UNLIT ? besideLook(this.body.scene, obs, bands) : undefined; }

  // Sample rows on demand so a thumbnail never maps a full film frame.
  private previewFilm?: FilmPass;
  private restAsked = false;
  private previewFormat?: GPUTextureFormat;
  // An sRGB thumbnail of this view through another film rig. A separate
  // small film pass keeps the viewer's meter state; the next viewer frame
  // restores its own LUT and viewport buffers.
  async renderFilmPreview(params: ProceduralGalaxyParams, camera: CameraState, obs: ObsState) {
    obs = seenObs(params, camera, obs);
    const dev = this.device;
    if (!dev || !obs.filmDevice || obs.filmDevice === 'telescope') throw Error('No film preview');
    await this.filmFetched(obs);
    // Its shaders are made in the background: on the spot they would hold the page up.
    if (!FilmPass.ready(dev, 'rgba8unorm', obs.filmDevice)) await FilmPass.warmup(dev, 'rgba8unorm', true);
    this.lease!.check();
    const width = Math.max(64, Math.floor(camera.width)), height = Math.max(64, Math.floor(camera.height));
    const row = Math.ceil(width*4/256)*256;
    const texture = dev.createTexture({ label: 'preview',size:[width,height], format:'rgba8unorm',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC});
    const buffer = dev.createBuffer({ label: 'preview, read',size:row*height, usage:GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ});
    const t0 = performance.now();
    let cpuMs = 0;
    try {
      const main = this.film;
      this.film = this.previewFilm;
      this.previewFormat = 'rgba8unorm';
      try {
        const {enc} = this.encodeSingleDisplayFrame(params, {...camera, width, height}, obs, () => texture.createView(), false, false, false);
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

  // Tell every pass which format the prepared telescope's planes have.
  private setPlaneFormat() {
    const flags = this.obsF32[75]! + 2 * Number(this.telescope!.packed);
    this.device!.queue.writeBuffer(this.obsBuf!, 75 * 4, new Float32Array([flags]));
  }

  // Post-optics scene-linear flux per render pixel (rgb), before the
  // detector and display. Tools use it to fit display transforms.
  async readTelescopeFlux(stride = 2) {
    const t=this.telescope, dev=this.device;
    if (!t || !dev) throw Error('No telescope image');
    const {width,height}=t;
    const buffer=dev.createBuffer({ label: 'film tap, read',size:width*height*16,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
    try {
      const encoder=dev.createCommandEncoder();
      encoder.copyBufferToBuffer(t.result,0,buffer,0,width*height*(t.packed ? 4 : 16));
      dev.queue.submit([encoder.finish()]);
      await this.lease!.map(buffer);
      this.lease!.check();
      const src=t.packed ? unpackLight(new Uint32Array(buffer.getMappedRange(),0,width*height)) : new Float32Array(buffer.getMappedRange());
      const w=Math.floor(width/stride), h=Math.floor(height/stride);
      const data=new Float32Array(w*h*3);
      for (let y=0;y<h;y++) for (let x=0;x<w;x++) for (let c=0;c<3;c++)
        data[(y*w+x)*3+c]=src[((y*stride)*width+x*stride)*4+c]!;
      return {width:w,height:h,data};
    } finally { buffer.destroy(); }
  }

  async readFilmTap() {
    const f=this.film, dev=this.device;
    if (!f || !dev) throw Error('No film exposure');
    const width=f.width, height=Math.min(144,f.height);
    const row=f.stride*16;
    const buffer=dev.createBuffer({ label: 'flux, read',size:height*row,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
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

  /** Those four, the frames added up, and the black, white and stretch of the picture. */
  async readExposurePlan(): Promise<[number, number, number, number, number, number, number, number]> {
    if (!this.device || !this.autoExpStateBuf) {
      return [1, 1, .24, 0, 1, 0, 1, 0];
    }
    const rb = this.device.createBuffer({
      label: 'exposure, read',
      size: 32,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.autoExpStateBuf, 0, rb, 0, 32);
    this.device.queue.submit([enc.finish()]);
    await this.lease!.map(rb);
    this.lease!.check();
    const f = this.owner.sanitise(new Float32Array(rb.getMappedRange()));
    const out: [number, number, number, number, number, number, number, number] = [f[0]!, f[1]!, f[2]!, f[3]!, f[4]!, f[5]!, f[6]!, f[7]!];
    rb.unmap();
    rb.destroy();
    return out;
  }

  private betweenGalaxies = false;
  /** Nothing of a scene with these parameters is still to be made before it can be shown: 'made' its catalogue, 'shown' its volumes too. */
  sceneState(params: ProceduralGalaxyParams): 'none' | 'made' | 'shown' {
    const key = catalogueKey(params);
    if (key === this.lastModelKey) return !this.dustVolume.vt || (!this.dustVolume.vt.awaiting && this.dustVolume.vt.sceneKey.startsWith(key)) ? 'shown' : 'made';
    return this.prepared?.key === key || this.history.get(key) ? 'made' : 'none';
  }
  /** Whether a scene can be made in the background at all. */
  get canPrepare() { return !!this.builder && navigator.hardwareConcurrency >= 4; }

  private builder?: Worker;
  private speculativeKey?: string;
  prefetchScenario(params: ProceduralGalaxyParams) {
    if (!this.builder || this.pendingSince || this.prepared || navigator.hardwareConcurrency < 4) return;
    const key = catalogueKey(params);
    if (key === this.lastModelKey || this.history.get(key)) return;
    this.speculativeKey = key;
    this.pendingSince = performance.now();
    this.pendingKey = key;
    try { this.builder.postMessage({key, params, reuseStars: false}); }
    catch { this.stopBuilder(); }
  }

  private editReady?: () => void;
  private pendingSince = 0;
  private prepared?: PreparedScene;

  private pendingKey = '';
  /** The visitor waits for the scene that is being made: not one made ahead, nor one of a drag. */
  private awaited = false;
  private tellMade(done: number) { if (this.awaited) tellProgress({ step: 'make', done, of: 1 }); if (done >= 1) this.awaited = false; }
  private startBuilder() {
    try {
      this.builder = spawn('catalogue', () => new Worker(new URL('./catalogue-worker.ts', import.meta.url), {type:'module'}), () => this.stopBuilder());
      this.builder.onmessage = (event: MessageEvent<PreparedScene | { share: number }>) => {
        if ('share' in event.data) { if (this.awaited) this.tellMade(event.data.share); return; }
        this.pendingSince = 0;
        this.tellMade(1);
        takeTides(event.data.tides);
        this.prepared = event.data;
        const ready = this.editReady;
        this.editReady = undefined;
        ready?.();
      };
    } catch { this.stopBuilder(); }
  }

  /** The next scene is another one, not an edit of this: a quick version of it may be shown first. */
  freshScene(): void { this.fresh = true; }
  private fresh = false;
  /** A new scene without its star-forming regions and old remnants, which take two thirds of the time to place. */
  private sketch?: PreparedScene & { of: string; shown?: boolean };
  private sketcher?: Worker;
  private startSketch(params: ProceduralGalaxyParams, of: string) {
    this.sketcher?.terminate();
    this.sketch = this.sketcher = undefined;
    if ((navigator.hardwareConcurrency ?? 4) < 4 || !params.enableHiiNebulae && params.enableHiiNebulae !== undefined) return;
    const quick = { ...params, enableHiiNebulae: false, smallNebulae: false };
    try {
      const worker = this.sketcher = spawn('quick catalogue', () => new Worker(new URL('./catalogue-worker.ts', import.meta.url), { type: 'module', name: SKETCH_WORKER }), () => worker.terminate());
      worker.onmessage = (event: MessageEvent<PreparedScene>) => {
        worker.terminate();
        if (this.sketcher !== worker) return;
        this.sketcher = undefined;
        if (this.pendingKey !== of || !this.pendingSince) return;
        takeTides(event.data.tides);
        this.sketch = { ...event.data, of };
        this.owner.onOpticsReady?.();
      };
      worker.postMessage({ key: catalogueKey(quick), params: quick, reuseStars: false });
    } catch { /* The whole scene comes all the same. */ }
  }

  // One job in flight, no backlog. While it runs the event loop continues
  // to accept edits. Readbacks and explicit renders always run synchronously.
  prepareEdit(params: ProceduralGalaxyParams, epoch: number, moving: boolean, ready?: () => void) {
    if (!this.builder || this.lastParamsEpoch === epoch) return params;
    const key = catalogueKey(params);
    if (key === this.lastModelKey || this.history.get(key) || this.catalogue?.key === key) {
      if (!this.speculativeKey) this.prepared = undefined;
      // A history hit can submit as soon as the input event finishes,
      // just like a worker reply. The session rechecks the epoch, scrub
      // state and GPU backpressure before drawing. Frame polls omit ready.
      if (ready && key !== this.lastModelKey) queueMicrotask(ready);
      return params;
    }
    if (this.speculativeKey) {
      if (this.speculativeKey === key) { this.editReady = ready ?? this.editReady; if (this.pendingSince && !moving) { this.awaited = true; this.tellMade(0); } }
      else this.prepared = undefined;
      // What is wanted now goes before what may be wanted next. A speculative result must never become a scrub sample.
      if (this.speculativeKey !== key && this.pendingSince) this.restartBuilder();
      this.speculativeKey = undefined;
    }
    if (this.prepared?.key === key) return params;
    if (this.pendingSince) {
      // A galaxy takes several seconds: the picture before stays, the page stays alive. Never make it here as well.
      if (this.pendingKey === key || moving) {
        if (performance.now() - this.pendingSince < BUILDER_PATIENCE_MS) return this.quickScene(key);
        this.stopBuilder();
        return params;
      }
      this.restartBuilder();
      if (!this.builder) return params;
    }
    // During a drag or playback, display a completed sample while the
    // next one generates. Once released, accept only the requested scene.
    const sample = moving && this.prepared ? JSON.parse(this.prepared.key) as ProceduralGalaxyParams : undefined;
    if (!sample) this.prepared = undefined;
    this.editReady = ready;
    this.pendingSince = performance.now();
    this.pendingKey = key;
    try {
      const prior = this.currentData?.structureCtx;
      const independent = !!prior?.gas && prior.useDustColumn && prior.wEllip <= .02;
      const reuseStars = !!prior && starInputs(prior.params, independent) === starInputs(params, independent);
      this.builder.postMessage({key, params, reuseStars});
    } catch {
      this.stopBuilder();
      return params;
    }
    if (!moving && (this.fresh || !this.currentData)) this.startSketch(params, key);
    this.fresh = false;
    if (!moving) { this.awaited = true; this.tellMade(0); }
    return sample ?? null;
  }

  /** The quick version of the scene that is being made, until it has been on screen; then nothing new until the whole one is there. */
  private quickScene(key: string): ProceduralGalaxyParams | null {
    const s = this.sketch;
    if (s?.of !== key || s.shown || this.asked || this.telescope?.making) return null;
    return JSON.parse(s.key) as ProceduralGalaxyParams;
  }

  /** Its job is no longer wanted, and a worker cannot be told so. */
  private restartBuilder() {
    this.builder?.terminate();
    this.pendingSince = 0;
    this.editReady = undefined;
    this.startBuilder();
  }

  private stopBuilder() {
    this.tellMade(1);
    this.builder?.terminate();
    this.builder = undefined;
    this.speculativeKey = undefined;
    this.editReady = undefined;
    this.pendingSince = 0;
    this.prepared = undefined;
  }

  /** The stored flows the parameters ask for, resolved against the current galaxy. */
  private flowSpecs: readonly FlowSpec[] = [];
  private flowSlots = 0;
  private flowRowsFor = '';
  private resolveFlows(params: ProceduralGalaxyParams): void {
    this.flowSpecs = [...(params.flows ?? []), ...(params.jets ? seededJets(this.currentData!.structureCtx.anchors, params.seed, params.jets) : [])];
    this.dustVolume.setStudy(params.study !== undefined && isStudy(params.study) ? params.study : null);
    // Without a flow the catalogue compiles as it always did.
    const lines = this.flowSpecs.length > 0;
    if (lines === this.cullReadsLines || !this.device) return;
    this.cullReadsLines = lines;
    this.cullPipes[Number(lines)] ??= this.lease!.scope('Pipeline cullCountPipe', () => this.device!.createComputePipeline({
      layout: 'auto', compute: { module: this.device!.createShaderModule({ code: this.cullCode(lines) }), entryPoint: 'main' } }));
    this.takeCull(false);
  }
  private cullCode(lines: boolean) { const code = resolveShaderImports(tileCullCountWgsl); return lines ? withFlow(code) : code; }
  /** The pass that places single stars: plain, with a hole that bends them, with stored flows, with both. */
  private takeCull(bends: boolean): void {
    const pipe = this.cullPipes[Number(this.cullReadsLines) + 2 * Number(bends)];
    if (!pipe || pipe === this.cullCountPipe) return;
    this.cullCountPipe = pipe; this.cullBends = bends;
    this.invalidateBindGroups();
    this.dustVolume.markInputsChanged();
  }
  private cullBends = false;
  private behind: { of: FarSky; reader: SkyReader } | null = null;
  private behindWgsl = '';
  /** Behind a hole the galaxy's light and dust are read in the direction from which each bent ray comes. The store for that is kept only while there is a hole. */
  private bendGalaxy(params: ProceduralGalaxyParams, obs: ObsState, camera: CameraState, f32: Float32Array): void {
    this.dustVolume.bentRays = !!this.body.scene?.spheres.some(s => s.hole) || readsSky(this.body.scene?.bent);
    const sky = this.dustVolume.bentSky;
    if (!sky) this.behind = null;
    else if (this.behind?.of !== sky) this.behind = { of: sky, reader: galaxyBehind(sky, this.behindWgsl ||= behindCode(resolveShaderImports(farSkyLightWgsl))) };
    this.body.sky = this.behind?.reader ?? null;
    this.starsRound(params, obs, camera, f32);
  }
  /** Where the cluster members stand in the frame's list, and the weights that list was last given. */
  private membersAt = 0;
  private pointWeights: Float32Array | null = null;
  private pointsOf: { data: GeneratedSplatBuffers; rows: Uint32Array } | null = null;
  /** The points that are not field stars, in the order of the frame's list: the model's own, the resident and the sought stars, members of clusters, the young groups near the eye. */
  private listedPoints(data: GeneratedSplatBuffers) {
    const weights = this.pointWeights, first = data.count + this.hierarchy.childPoolCapacity, resident = this.residentStars, n = resident ? resident.length / RADIATIVE_SPLAT_3D_FLOATS : 0, near = this.nearGroups.copy;
    if (this.pointsOf?.data !== data) this.pointsOf = { data, rows: pointRows(data.splats, data.count) };
    const from = (at: number) => (i: number) => weights?.[at + i] ?? 1, members = this.clusters.sources.length ? this.clusters.members.count : 0;
    return [{ records: data.splats, count: data.count, rows: this.pointsOf.rows, weight: from(0) }, ...resident ? [{ records: resident, count: n, weight: from(first) }] : [],
      { records: this.dynamicStarsCpu, count: Math.max(0, this.membersAt - first - n), weight: from(first + n) }, { records: new Float32Array(this.clusters.members.buf.buffer), count: members, weight: from(this.membersAt) }, ...near ? [{ records: near, count: near.length / RADIATIVE_SPLAT_3D_FLOATS }] : []];
  }
  private skyField: StellarField | null = null;
  /** For a sky through bent space: every single star round the eye, not only those in the picture, sought as the picture's own are, by six looks of a right angle (lens/points.ts). */
  private starsRound(params: ProceduralGalaxyParams, obs: ObsState, camera: CameraState, f32: Float32Array): void {
    const data = this.currentData;
    if (!data || !readsSky(this.body.scene?.bent)) { this.body.stars = null; this.skyField = null; return; }
    const points = this.listedPoints(data), eye = cameraEye(camera), focal = cameraFocalPx(camera), key = JSON.stringify([this.lastModelKey, eye, focal, transportKey(obs), obs.showAtRest, [...this.camOpticsF32.subarray(16, 28)].map(x => x.toPrecision(3)), this.camOpticsF32[1], f32[28], this.nearGroups.copy?.length, this.nearGroups.key, points.map(l => { let sum = 0; for (let j = 0, n = l.rows?.length ?? l.count; j < n; j++) sum += l.weight?.(l.rows ? l.rows[j]! : j) ?? 1; return sum.toPrecision(4); })]);
    if (this.body.stars?.key === key) return;
    const detector = { optics: this.camOpticsF32.slice(), pixel: f32[28]! };
    const field = this.skyField ??= new StellarField(), reserved = resolvedStarFracOf(params, data.structureCtx), far = Math.sqrt(f32[29]!) * f32[49]!;
    this.body.stars = { key, slide: () => slideOf(obs), stars: () => {
      const { lut, kExt } = compileBandLut(obs), lists = Array.from({ length: 6 }, (_, face) => {
        const side = Math.min(2 * focal, 8192), look = { ...camera, mode: 'fly', flyPos: [...eye], flyQuat: mat3ToQuat(faceAxes(face)), flyVel: undefined, flyBankRad: 0, goToFlight: null, aim: undefined, winding: 1, sensorShortMm: undefined, focalLength_mm: undefined, fovYDeg: 90, width: side, height: side } as unknown as CameraState;
        // Two faces share the stars on their edge: each keeps those that are most along its own axis.
        const count = field.project(data, look, reserved), records = field.list.slice(0, count * RADIATIVE_SPLAT_3D_FLOATS), of = (i: number) => placeOf([0, 1, 2].map(k => records[i * RADIATIVE_SPLAT_3D_FLOATS + Word.pos + k]! - eye[k]!)).face;
        return { records, count, weight: (i: number) => +(of(i) === face) };
      });
      return starSky([...lists, ...points], eye, lut, kExt, far, this.body.cfg[2], detector);
    } };
  }
  private starBendBuf: GPUBuffer | null = null;
  private starsSought = 0;
  /** Behind a hole a star is put where it is seen (lens/stars.wgsl). The pass for that is made in the background when the first hole comes, and until then the stars stand where they are. */
  private bendStars(params: ProceduralGalaxyParams): void {
    const bend = this.body.starBend, device = this.device!, lines = this.cullReadsLines, at = Number(lines) + 2;
    // Stars are sought for a picture before its hole is known. A wider edge than was sought is drawn again.
    const past = bend?.past ?? 0;
    if (past > this.starsSought * 1.02 + 1e-6) this.renew();
    this.starsSought = past;
    if (!bend) { this.takeCull(false); return; }
    if (!(at in this.cullPipes)) {
      this.cullPipes[at] = undefined;
      const label = 'tile cull count, bent';
      void computePipeline(device, label, { label, layout: 'auto', compute: { module: device.createShaderModule({ label, code: bentStars(this.cullCode(lines)) }), entryPoint: 'main' } }).then(pipe => {
        if (this.device !== device) return;
        this.cullPipes[at] = pipe; this.renew();
      }, (e: unknown) => console.error('Stars behind the black hole are drawn where they are, not where they are seen: the shader could not be made.', e));
    }
    this.starBendBuf ??= this.lease!.scope('Star bend', () => device.createBuffer({ label: 'star bend', size: STAR_BEND_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
    const unitsPerKm = PC_PER_KM / 1e3 / galaxyScale(params), was = this.starBendRows, now = bend.rays.uniform(bend.holeKm.map(x => x * unitsPerKm), bend.least);
    if (!was || now.some((x, i) => x !== was[i])) { this.starBendRows = now; device.queue.writeBuffer(this.starBendBuf, 0, now); this.dustVolume.markInputsChanged(); }
    this.takeCull(true);
  }
  private starBendRows: Float32Array | null = null;
  /** Copies of the stars that are seen a second time, inside the ring of a hole, at the end of the list. Returns how many. The hole is that of the picture before: at rest the same. */
  private secondImages(count: number, to: number, camera: CameraState, params: ProceduralGalaxyParams): number {
    const bend = this.body.starBend;
    if (!bend || !this.cullBends) return 0;
    const units = PC_PER_KM / 1e3 / galaxyScale(params), hole = bend.holeKm.map(x => x * units), s = this.stellarField.list, stride = RADIATIVE_SPLAT_3D_FLOATS, eye = cameraEye(camera), r = cameraRotationMatrix(camera);
    const at = (i: number) => { const o = i * stride + Word.pos, p = [0, 1, 2].map(k => s[o + k]! - eye[k]!); return [0, 1, 2].map(k => r[3 * k]! * p[0]! + r[3 * k + 1]! * p[1]! + r[3 * k + 2]! * p[2]!); };
    const list = withSecond(count, at, hole, bend.rays);
    if (!list.length) return 0;
    const copy = new Float32Array(list.length * stride);
    list.forEach((i, k) => copy.set(s.subarray(i * stride, (i + 1) * stride), k * stride));
    this.lodWeightsCpu.fill(-1, to, to + list.length);
    this.device!.queue.writeBuffer(this.splatsBuf!, to * stride * 4, copy); this.device!.queue.writeBuffer(this.lodWeightsBuf!, to * 4, this.lodWeightsCpu.buffer, to * 4, list.length * 4);
    return list.length;
  }
  /** The camera with a near plane that does not cut the stored flow in front of it. */
  private nearFlows(camera: CameraState): CameraState {
    if (!this.flowSpecs.length) return camera;
    const near = camera.nearClip ?? 0.012, nearClip = this.dustVolume.flows.nearClip(cameraEye(camera), near);
    return nearClip === near ? camera : { ...camera, nearClip };
  }
  private cullReadsLines = false;
  private cullPipes: (GPUComputePipeline | undefined)[] = [];

  private rebuildModelIfNeeded(params: ProceduralGalaxyParams, paramsEpoch?: number): void {
    const slots = FLOW_SLOTS * ((params.flows?.length ?? 0) + (params.jets ?? 0));
    // More room for packets means new buffers, which the catalogue must fill again.
    if (slots > this.flowSlots) { this.flowSlots = slots; this.lastModelKey = ''; this.lastParamsEpoch = -1; }
    this.rebuildCatalogue(params, paramsEpoch);
    this.resolveFlows(params);
  }

  private rebuildCatalogue(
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

    const key = catalogueKey(params);
    if (key === this.lastModelKey && this.currentData) {
      if (paramsEpoch !== undefined) this.lastParamsEpoch = paramsEpoch;
      return;
    }

    // The CPU catalogue survives a reset. GPU residency and LOD weights
    // must still be rebuilt, even on a catalogue hit.
    const quick = this.sketch?.key === key ? this.sketch : undefined;
    const prepared = this.prepared?.key === key ? this.prepared : quick;
    if (!quick) { if (!this.speculativeKey || prepared) this.prepared = undefined; this.sketch = undefined; }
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
    this.lastFieldPose = '';
    this.lastModelKey = key;
    this.lastParamsEpoch = paramsEpoch ?? -1;
    this.modelRebuilds++;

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
    // One galaxy in its own frame: its young groups are drawn themselves.
    const own = USE_GAS_FIELD && !!data.structureCtx.youngStars && (data.galaxies?.length ?? 1) === 1;
    this.nearGroups.destroy();
    this.nearGroups = new NearGroups(own ? data.structureCtx : undefined, data.splats, data.count);
    this.clusters = new ClusterFrame(data.splats, data.structureCtx, own);
    const totalSlots = macroAndLodSlots + baseCount + this.currentDynamicCap + this.clusters.members.capacity;
    this.ensureSplatBuffers(totalSlots + (USE_GAS_FIELD ? FIELD_CAP + NEAR_CAP + COPIES : 0) + this.flowSlots);

    // Bound the temporary copy made by writeBuffer for a large catalogue.
    sanitiseSplats(data.splats, data.count, this.owner.notice);
    const bytes = data.count * RADIATIVE_SPLAT_3D_BYTES;
    const chunk = 4 << 20;
    for (let offset = 0; offset < bytes; offset += chunk) {
      this.device.queue.writeBuffer(this.splatsBuf!, offset, data.splats.buffer,
        data.splats.byteOffset + offset, Math.min(chunk, bytes - offset));
    }
    this.dustVolume.markInputsChanged();
    // Child slots end immediately before this block. A resized macro
    // pool, fixture upload or replacement buffer invalidates residency.
    const resident = buffer === this.splatsBuf && !this.residualsDirtyFromFixture &&
      prior?.count === data.count && this.residentStars === baseStars;
    this.residentStars = baseStars;
    this.populationWeights.setResident(baseStars);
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
      retire(this.device, this.residualsBuf);
      this.residualsBuf = this.residuals(1);
      this.invalidateBindGroups();
      this.dustVolume.markInputsChanged();
      this.residualsDirtyFromFixture = false;
    }

    this.hierarchy.setBaseScene(
      data.splats,
      data.count,
      params.seed,
      defaultsRaw.hierarchy.brick_size,
    );
  }

  /** Where the tree of a small world's leaf stands, while that scene is shown. */
  private planted: { cell: Cell; item: object } | null = null;
  private uproot(): void { if (this.planted) this.owner.things.drop(this.planted.cell, tree); this.planted = null; }
  private bodiesAsked?: Promise<void>; private bodiesComing = 0;
  /** A first system shows once its shader and tables are made; until then the galaxy is drawn without it. */
  showBodies(scene: BodyScene | null): void {
    if (scene && !this.body.compiled) {
      this.bodiesComing++;
      this.bodiesAsked = this.body.prepare(scene).then(() => {
        if (!this.device || this.owner.bodies !== scene) return;
        this.showBodies(scene);
        this.owner.onOpticsReady?.();
      }, (e: unknown) => console.error('The star system cannot be drawn.', e)).finally(() => { this.bodiesComing--; /* Refused too: one more picture says that nothing is prepared any longer. */ this.owner.onOpticsReady?.(); });
      return;
    }
    if (scene !== this.body.scene && !scene?.small?.length) this.uproot();
    this.body.scene = scene;
    this.opticalFrame = null;
    this.filmSceneKey = undefined;
  }

  /** Makes the star systems' shader before one is shown; a refusal is said when it is. */
  prepareBodies(): Promise<void> { return this.body.compile().catch(() => {}); }
  heldStars() { return this.starfield.held(); }

  getDebugOctreeBoxes(): readonly OctreeCellDebugBox[] {
    return this.starfield.getDebugOctreeBoxes();
  }

  /** The brick tree's nodes for the octree view (empty until the scene's tree is built). */
  getDebugOctree(channel: 'dust' | 'gas' | 'ionised'): { nodes: readonly VtDebugNode[]; rootLevel: number } {
    const vt = this.dustVolume.vt;
    return { nodes: vt?.debugTree(channel) ?? [], rootLevel: vt?.rootLevel ?? 0 };
  }

  /** What the march reads along one camera ray: the first content node's level and the step-footprint level there. */
  probeOctree(eye: [number, number, number], dir: [number, number, number], pix: number) {
    return this.dustVolume.vt?.probe(eye, dir, pix) ?? null;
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

  /** The film chain spans several passes. Its first compute pass opens slot 14 and the scan draw closes it. */
  private filmTimestamps(enabled: boolean): FilmTimestamps | undefined {
    if (!enabled || !this.hasTimestampQuery || !this.tsQuerySet) return undefined;
    return {querySet: this.tsQuerySet, begin: 28, end: 29};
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
    runAutoExposure = false,
    recordTimestamps = false,
  ): FrameContext {
    this.ensureProjected(activeSlots);
    this.ensureBindGroups();
    this.resolveFrameBindings();
    const ctx = this.frameCtx;
    ctx.tsOn = recordTimestamps && this.hasTimestampQuery && this.tsQuerySet !== null;
    ctx.lodDispatches = this.lodDispatches;
    if (this.lodDispatches.length > 0) this.dustVolume.markInputsChanged();
    ctx.activeSlots = activeSlots;
    ctx.tilesX = tilesX;
    ctx.tilesY = tilesY;
    ctx.numTiles = numTiles;
    ctx.halfW = halfW;
    ctx.halfH = halfH;
    ctx.width = width;
    ctx.height = height;
    ctx.runAutoExposure = runAutoExposure;
    ctx.tileField = this.tileField;
    ctx.displayTarget = null;
    ctx.telescope = undefined;
    ctx.linearTarget = null;
    ctx.linearReadback = null;
    ctx.fixtureReadback = null;
    ctx.guard = ctx.cut = ctx.between = ctx.within = ctx.average = undefined;
    ctx.deferDust = false;
    return ctx;
  }

  /** What only film, filter layers and readbacks draw with: made when a pass reads it. */
  private lateBindings(): FrameBindings {
    const pipe = (entryPoint: string) => this.lease!.scope(`Pipeline ${entryPoint}`, () => this.device!.createRenderPipeline({ layout: 'auto',
      vertex: { module: this.skyShaderMod, entryPoint: 'vs_main' }, fragment: { module: this.skyShaderMod, entryPoint, targets: [{ format: 'rgba32float' }] } }));
    const group = (p: GPURenderPipeline, entries: GPUBindGroupEntry[]) => this.device!.createBindGroup({ layout: p.getBindGroupLayout(0), entries });
    const linear = () => this.skyLinearPipe ??= pipe('fs_main'), optics = () => this.opticsPipe ??= pipe('fs_display');
    return Object.defineProperties({}, {
      skyLinearPipe: { get: linear }, skyLinearBg: { get: () => this.skyLinearBg ??= group(linear(), this.linearEntries) },
      opticsPipe: { get: optics }, opticsBg: { get: () => this.opticsBg ??= group(optics(), this.opticsEntries) },
    }) as FrameBindings;
  }

  private resolveFrameBindings(): void {
    const b = this.frameBindings;
    b.lodPipe = this.lodPipe!;
    b.lodPassBgs = this.lodPassBgs;
    b.clearTilesPipe = this.clearTilesPipe!;
    b.clearBg = this.clearBg!;
    b.cullCountPipe = this.cullCountPipe!;
    b.cullBg = this.cullBg!;
    b.dustVolume = this.dustVolume;
    b.body = this.body;
    b.items = this.items;
    b.prefixTilesPipe = this.prefixTilesPipe!;
    b.prefixBg = this.prefixBg!;
    b.scatterTilesPipe = this.scatterTilesPipe!;
    b.scatterBg = this.scatterBg!;
    b.shortSortPipe = this.shortSortPipe;
    b.shortSortBg = this.shortSortBg!;
    b.sortTilesPipe = this.sortTilesPipe!;
    b.sortBg = this.sortBg!;
    b.rasterTilesPipe = this.rasterTilesPipe!;
    b.rasterBg = this.rasterBg!;
    b.spillPipe = this.spillPipe!;
    b.spillBg = this.spillBg!;
    b.spillDispatch = this.spillDispatch!;
    b.autoExpHistPipe = this.autoExpHistPipe!;
    b.autoExpHistBg = this.autoExpHistBg!;
    b.autoExpAdaptPipe = this.autoExpAdaptPipe!;
    b.autoExpAdaptBg = this.autoExpAdaptBg!;
    b.cells = undefined;
    b.look = this.lookPass;
    b.displayBundle = this.displayBundle;
    b.skyDisplayPipe = this.skyDisplayPipe!;
    b.skyDisplayBg = this.skyDisplayBg!;
    b.sceneTilesPipe = this.sceneTilesPipe;
    b.sceneTilesBg = this.sceneTilesBg;
    b.skyCellsPipe = this.skyCellsPipe;
    b.skyCellsBg = this.skyCellsBg;
    b.fieldKnotsPipe = this.fieldKnotsPipe;
    b.fieldKnotsBg = this.fieldKnotsBg;
    b.fieldTestsPipe = this.fieldTestsPipe;
    b.fieldTestsBg = this.fieldTestsBg;
    b.fgEmissionBuf = this.fgEmissionBuf!;
    b.brightExtractArgs =
      this.obsBuf && this.projPrimsBuf && this.tileBoundsBuf && this.autoExpStateBuf
        ? {
            obsBuf: this.obsBuf,
            projPrimsBuf: this.projPrimsBuf,
            tileBoundsBuf: this.tileBoundsBuf,
            autoExpStateBuf: this.autoExpStateBuf,
            layerViews: [this.items.layer.through.createView(), this.items.layer.dist.createView()],
          }
        : undefined;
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

  private encodeSingleDisplayFrame(
    params: ProceduralGalaxyParams,
    camera: CameraState,
    obs: ObsState,
    targetView: () => GPUTextureView,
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
    this.dustVolume.setShafts(obs.dustShafts ?? 0);
    const { tilesX, tilesY, numTiles, halfW, halfH } = this.ensureViewportBuffers(w, h, obs.shaderDebugMode === 5, true);
    const seen = { channels: channelBands(obs), z: bandRedshift(obs) }, look = lookIn(this.body.scene, obs, seen);
    if (this.lookPass.prepare(look, w, h)) this.invalidateBindGroups();
    // Without a stated headroom assume two stops, as most HDR screens give.
    this.lookPass.write(look, h, this.encoding === 'sdr' ? 1 : Math.min(8, Math.max(1, obs.displayHeadroom ?? 4)), whiteFor(obs), this.beside(camera, obs, seen), this.lit(camera, obs).film, this.glareMost);
    const film = obs.filmDevice && obs.filmDevice !== 'telescope' && !obs.shaderDebugMode
      ? obs.filmDevice : undefined;
    if (film) {
      this.telescope!.releaseTransfer();
      this.telescope!.sizePlanes(false);
      camera = filmCamera(camera,film,obs.filmCrop,obs.filmPresentation);
      obs = {...obs, presentMode:1, autoExposure:false, preferHdrDisplay:false,
        cameraPreset:'ideal_space',exposureProgram:undefined,apertureDiameterM:undefined,
        // Stars stand out by the time the shutter is open. On automatic that is what the meter came to, once it has.
        exposureTimeSec:(obs.filmAutomatic ?? true) && this.film?.seconds || (obs.filmSeconds ?? 1/60),
        motionBlurStrength:0, artefactMode:'none', viewSurveyMode:'mode_a'};
    } else if (this.film) {
      this.film.destroy();
      this.film = undefined;
    }
    const geometryPolicy = obs.presentMode === 1 ? 'native' : 'literal';
    const effCam = this.nearFlows(resolveCameraGeometry(camera, geometryPolicy, data.structureCtx.anchors));

    const tCpu0 = performance.now();
    const macroAndLodSlots = data.count + this.hierarchy.childPoolCapacity;
    const hierRes = this.hierarchy.update(effCam, this.lodWeightsCpu, collectDebug);
    const { tasks, stats } = hierRes;
    const tAfterHier = performance.now();

    const baseStarEnd = macroAndLodSlots + this.currentBaseStarCount;
    this.starfield.past = this.body.starBend?.past ?? 0;
    const sfStats = this.starfield.updateDynamicOctree(
      effCam,
      this.dynamicStarsCpu,
      this.lodWeightsCpu,
      baseStarEnd,
      this.dynamicCap,
      collectDebug,
      undefined, USE_GAS_FIELD ? projectedFraction(effCam) : 0,
    );
    this.uploadDynamicSuffix(baseStarEnd, sfStats);
    const tAfterSf = performance.now();

    let activeTotalSlots = baseStarEnd + sfStats.dynamicPrimCount;
    if (sfStats.splatsChanged) this.dustVolume.markInputsChanged();
    if (!this.clusters.sources.length && (!hierRes.weightsUnchanged || !sfStats.weightsUnchanged)) {
      this.uploadPopulationWeights(macroAndLodSlots, activeTotalSlots);
    }

    // The next frames repeat this one's camera step, in any mode. A wrong
    // guess wastes worker time: the frame itself always completes for the
    // real eye.
    const last = this.previousCamera;
    const stepMs = tCpu0 - this.previousCameraMs;
    this.previousCamera = film ? undefined : { ...effCam };
    this.previousCameraMs = tCpu0;
    const moving = !!last && !film && last.width === effCam.width && last.height === effCam.height &&
      last.mode === effCam.mode && cameraViewKey(last) !== cameraViewKey(effCam);
    // Frames that start within `ms`, at least two and at most `most`.
    const within = (ms: number, most: number) => Math.min(most, Math.max(2, Math.floor(ms / Math.max(stepMs, 1))));

    if (USE_GAS_FIELD && this.prefetch?.available && !film && projectedFraction(effCam)) {
      const reserved = resolvedStarFracOf(params, data.structureCtx);
      const wants = moving ? this.stellarField.wants(cameraAhead(last, effCam, within(120, 6))) : [];
      // At rest, prepare the lists a jump in focal length would need.
      const still = !moving && this.stellarField.pointing !== this.lastFieldPose;
      if ((wants.length || still) && (this.workerStellarData !== data || this.workerStellarKey !== this.lastModelKey)) {
        this.workerStellarData = data;
        this.workerStellarKey = this.lastModelKey;
        this.prefetch.post({
          type: 'stellarData', modelKey: this.lastModelKey,
          data: {splats:data.splats, count:data.count, structureCtx:{params:data.structureCtx.params}},
        });
      }
      if (wants.length) this.prefetch.post({ type: 'stellarRefill', modelKey: this.lastModelKey, wants, reserved });
      else if (still) {
        this.lastFieldPose = this.stellarField.pointing;
        this.prefetch.post({ type: 'stellarCones', modelKey: this.lastModelKey, camera: effCam, reserved });
      }
    }

    if (moving && this.workers.some(worker => worker.available)) {
      // Small cells last less than a frame, so ask for every frame ahead.
      const poses = Array.from({ length: within(250, 14) }, (_, i) => cameraAhead(last, effCam, i + 1));
      const modelKey = this.lastModelKey;
      this.workers.forEach((worker, shard) => {
        if (!worker.available) return;
        // Structured cloning the gas tables and anchors is useful only
        // when we actually predict a flight. Worker messages are FIFO.
        if (this.workerModelKeys[shard] !== modelKey) {
          worker.post({ type: 'setContext', modelKey, ctx: data.structureCtx });
          this.workerModelKeys[shard] = modelKey;
        }
        worker.post({ type: 'prefetch', modelKey, poses, maxNewCells: 250, shard, shards: this.workers.length });
      });
    }

    const previousFilmScene = this.filmSceneKey;
    activeTotalSlots = this.writeObsAndLutBuffers(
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

    const dbg = obs.shaderDebugMode ?? 0;
    const telescope = this.telescope!;
    const supplements = !dbg && !this.opticalCamera.virtualCamera ? this.supplements : [];
    if (!film && !supplements.length) telescope.releaseScene();
    if (!film) telescope.prepare(
      {
        supplements,
        bypass: !!dbg || obs.presentMode !== 1,
        farWings: obs.farWings,
        pixelScaleArcsec: renderGrid(params, effCam, obs).pixelScaleArcsec * (this.opticalCamera.finder ?? 1),
        camera:
          dbg || obs.presentMode !== 1 ? PHYSICAL_CAMERA_PRESETS.ideal_space : this.opticalCamera,
        survey: {
          id: obs.surveyPreset,
          bandIds: obs.bandIds,
          wavelengthsUm: idealSpectralView(obs, this.opticalCamera.presetId) ? IDEAL_VIEW_UM : resolveBandWavelengthsUm({ ...obs, presentMode: 2 }),
        },
      },
      points,
      !dbg && obs.artefactMode === 'ghost',
      this.deferOptics && !collectDebug && !reference,
    );
    this.setPlaneFormat();
    this.ensureEmission(this.telescope!.packed);
    this.ensureProjected(activeTotalSlots);
    this.ensureBindGroups();
    this.holding = this.deferOptics && this.waitsForShaders(film, supplements.length > 0);
    // Dust march groups over the submit budget go to the queue as they are encoded.
    const clock = this.dustVolume.clock;
    const lease = this.lease!, { faults } = this.owner, pieces = this.pieces = new FramePieces((label, run) => lease.scope(label, run), () => faults.careful > 0 || !!this.previewFormat);
    const sound = this.frameSound(lease);
    const {enc, cut: cutPiece, send} = splitEncoder(dev, (cmd, kind, ms, pixels, band) => {
      dev.queue.submit([cmd]);
      this.owner.sent = { kind, passes: pieces.sent, joined: !clock.splitRest };
      clock.track(dev.queue.onSubmittedWorkDone(), kind, ms, pixels, band, sound);
    });
    const cut: SubmitCut = (...piece) => pieces.send(() => cutPiece(...piece));
    if (this.recon.taa && !this.average) {
      const lease = this.lease!, made = this.average = new TemporalAA(dev, resolveShaderImports(pictureAverageWgsl));
      void made.made.then(() => { if (lease.active) this.owner.onOpticsReady?.(); }, (e: unknown) => console.error('The average of the picture did not compile; it is drawn without.', e));
    }
    this.dustVolume.averaged = this.recon.layers && !film && !reference && !dbg && obs.presentMode === 1 && !collectDebug ? this.recon : null;
    const averaged = this.recon.taa && this.average!.ready && !film && !reference && !dbg && obs.presentMode === 1 && !collectDebug && !this.dustVolume.converge;
    this.dustVolume.wander = averaged ? this.recon.filter : 0;
    this.stageLodSpawn(tasks, params.seed, data.count);
    const tAfterLodCpu = performance.now();

    const ctx = this.prepareFrameContext(
      activeTotalSlots,
      tilesX,
      tilesY,
      numTiles,
      halfW,
      halfH,
      w,
      h,
      obs.presentMode === 1,
      recordTimestamps,
    );
    ctx.telescope = telescope;
    ctx.cut = cut;
    if (averaged) ctx.average = this.averaging(effCam, params, obs, w, h);
    else this.average?.reset();
    const guard = ctx.guard = pieces.noting(faults.guard((label, run) => lease.scope(label, run), send));
    // A careful frame sends each pass alone already, inside the pass's scope.
    ctx.between = () => { if (!faults.careful) ctx.within!(); };
    ctx.within = () => {
      if (!clock.splitRest) return;
      const march = this.dustVolume.takeFrameMarch();
      cut('rest', clock.estimate('rest'), march.pixels, march.band);
    };
    const pitch = this.camOpticsF32[24]!;
    if (!film && !dbg && obs.presentMode === 1 && pitch >= 2) {
      // Round outwards by one more cell than the GPU to allow for f32 division.
      const x = 2*(Math.ceil(w/(2*pitch))+3);
      const y = 2*(Math.ceil(h/(2*pitch))+3);
      const phases = this.camOpticsF32[13] ? 1 : 4;
      if (x*y*phases <= w*h) {
        this.ensureCells(x*y*phases);
        ctx.b.cells = {expose: this.exposeCells, write: this.cellWrite!,
          display: this.displayCells, read: this.cellRead!, x: Math.ceil(x/8), y: Math.ceil(y/8), phases};
      }
    }
    ctx.displayTarget = targetView;
    ctx.lack = this.lack = { none: '' };
    // Passes share a submit only where these, in this scene and size, are known to be short together.
    const { scene: system } = this.body, view = [this.modelRebuilds, `${w}x${h}`, system?.frame.id, ...system?.spheres.map(s => s.id) ?? []].join('|');
    const expects = (...passes: string[]) => clock.expects(view, [...passes, ...system ? [`bodies: ${this.body.parts}`] : [], ...obs.drawn ? [`drawn: ${obs.drawn.mode}`] : [], ...obs.darkMatter ? ['dark matter'] : [], ...obs.numbers ? ['numbers'] : [], ...obs.sense ? [`senses: ${obs.sense}`] : []], !faults.careful);
    let tsMask = 0;
    // The stars that came are kept, all else waits, and the canvas is not touched: the picture before stays on it.
    if (this.holding) { expects(...lodWarmupGraph.plan(ctx)); tsMask = lodWarmupGraph.execute(enc, ctx); }
    else if (film) {
      ctx.runAutoExposure = false;
      // The spectral basis uses the device. Framing and shutter are
      // already applied to effCam and exposureTimeSec above. Remaining
      // film controls only enter FilmPass, which still runs every frame.
      const sceneKey = JSON.stringify([this.modelRebuilds,orderedFields(effCam),orderedFields(obs),showCritCaustics],
        (key,value) => key.startsWith('film') && key !== 'filmDevice' ? undefined : value);
      const sceneChanged = this.dustVolume.accumulating || previousFilmScene !== sceneKey || !hierRes.weightsUnchanged || !sfStats.weightsUnchanged ||
          tasks.length || sfStats.splatsChanged || !!points || collectDebug || reference;
      expects(...sceneChanged ? filmSceneGraph.plan(ctx) : [], 'film');
      if (sceneChanged) {
        tsMask = filmSceneGraph.execute(enc,ctx);
      }
      // A full film snapshot still computes the same incident photons.
      // Reuse them on the next chemistry edit. Reference draws always
      // recompute, and a changing catalogue invalidates reuse above.
      if (!points && !collectDebug && !this.previewFormat && !(reference && obs.focalLengthM)) {
        this.filmSceneKey = sceneKey;
      }
      const format = this.previewFormat ?? this.format;
      if (!this.film || this.film.width !== w || this.film.height !== h || this.film.format !== format) {
        this.film?.destroy();
        this.film = this.lease!.scope('Film camera', () => new FilmPass(dev,w,h,format,this.lease,() => this.telescope!,() => this.fgEmissionBuf!));
        this.film.onSeconds = () => this.owner.onOpticsReady?.();
      }
      if (ctx.tsOn) tsMask |= 1 << 14;
      const drawFilm = () => this.film!.encode(enc,ctx.telescope!.scene,targetView,{
        id: film, stackCount:obs.stackCount ?? 1, p3: this.gamut === 'display-p3' && !this.previewFormat, perPixelFlux:true,
        focalMm: effCam.filmFocalMm, unlockOptics: obs.unlockOptics,
        cdPerUnit:  108864e-9/renderGrid(params,effCam,obs).solidAngleArcsec2,
        skyCd: skyGlow(camera, this.owner.bodies?.spheres, obs.filmSkyMag),
        seconds: obs.filmSeconds ?? 1/60, fNumber: obs.filmAperture ?? 1.8,
        program: obs.filmProgram, index: obs.filmIndex, metering: obs.meteringMode,
        automatic: obs.filmAutomatic ?? true, tracking: obs.filmTracking ?? false, still: !onTurningGround(camera), handHeld: obs.filmHandHeld,
        temperatureC: obs.filmTemperatureC, developmentMin: obs.filmDevelopmentMin,
        leak: obs.filmLeak, leakStyle: obs.filmLeakStyle, ageYears: obs.filmAgeYears, storageC: obs.filmStorageC, defects: obs.filmDefects, pullSpeed: obs.filmPullSpeed, shield: obs.filmShield, pocket: obs.filmPocket,
        spread: obs.filmSpread, presentation: obs.filmPresentation, frameEdition: obs.filmFrameEdition,
        doseMRPerYear: obs.filmDoseMRPerYear,
        dust: obs.filmDust, hair: obs.filmHair, scratches: obs.filmScratches, lightPiping: obs.filmLightPiping,
        backingFog: obs.filmBackingFog, pressureMarks: obs.filmPressureMarks, frameNumber: obs.filmFrameNumber,
        crop: obs.filmCrop ?? 1, frame: obs.detectorFrame ?? params.seed, exposure: obs.filmExposureIndex ?? (grainPerExposure(film,obs.filmGrainPerExposure) ? this.exposureSeed : 0),
      }, false, this.filmTimestamps(ctx.tsOn), Boolean(sceneChanged));
      if (this.lack.none) { /* No true light to expose the film with. */ }
      else if (!ctx.guard) drawFilm();
      else if (!ctx.guard.skips('film')) ctx.guard.run('film', drawFilm);
      else this.lack.none = 'film';
    } else if (supplements.length) {
      // Queue writes happen before submission. Encode the layer selector
      // between draws so each sees its own LUT and the same spawned stars.
      expects(...lodWarmupGraph.plan(ctx), `filters: ${supplements.length}`, ...displayGraph.plan({ ...ctx, lodDispatches: [] }));
      tsMask = lodWarmupGraph.execute(enc, ctx);
      const selectLayer = (index: number) =>
        enc.copyBufferToBuffer(
          this.bandLutBuf!,
          MAX_SYSTEMS * 4 * BAND_LUT_TOTAL_VEC4S * 16 + 4 * index,
          this.obsBuf!,
          27 * 4,
          4,
        );
      // The layers share one march where it can carry them; each then finds its own result.
      const sourceCtx = { ...ctx, tsOn: false };
      const together = () => this.dustVolume.encodeLayers(enc, ctx.activeSlots, supplements.length, (layer) => {
        selectLayer(layer + 1);
        clearTilesPass.encode(enc, sourceCtx);
        cullCountPass.encode(enc, sourceCtx);
      }, ctx.timestampWrites(30, ctx.tsOn), ctx.timestampWrites(29, ctx.tsOn), cut);
      if (!guard.skips('march for all filters') && guard.run('march for all filters', together) && ctx.tsOn) tsMask |= (1 << 29) | (1 << 30);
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
    } else { expects(...displayGraph.plan(ctx)); tsMask = displayGraph.execute(enc, ctx); }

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
      activeSplatCount: macroActive + activeTotalSlots - macroAndLodSlots,
    };
  }

  /** The pass for want of which this frame has no true picture. */
  private lack = { none: '' };
  /** This frame draws nothing new: shaders it needs are being made. */
  private holding = false;
  /** The film, or the layers, whose shaders are being made. */
  private asked?: string;
  /** What could not be made: tried again when something else is wanted. */
  private gaveUp?: string;
  private waitsForShaders(film: ObsState['filmDevice'], layers: boolean): boolean {
    if (!film && this.telescope!.hold()) return true;
    const device = this.device!, { format } = this;
    const id = film && film !== 'telescope' ? film : undefined, wants = id ?? 'layers';
    // Another view does not wait for what this one no longer needs: a film's table may never come.
    if (this.asked === wants && (id || layers)) return true;
    if (this.gaveUp === wants || !(id ? !FilmPass.ready(device, format, id) || !this.skyLinearPipe : layers && !this.skyLinearPipe)) return false;
    this.asked = wants;
    const linear = renderPipeline(device, 'fs_main', { layout: 'auto', vertex: { module: this.skyShaderMod, entryPoint: 'vs_main' },
      fragment: { module: this.skyShaderMod, entryPoint: 'fs_main', targets: [{ format: 'rgba32float' }] } }, true).then(p => { this.skyLinearPipe ??= p; });
    // What cannot be made is left to the frame, which says what is wrong with it.
    heard(Promise.all([linear, id && FilmPass.warmup(device, format, true), id && FilmPass.loadFilm(id)]).then(() => { this.gaveUp = undefined; }, () => { this.gaveUp = wants; }).then(() => {
      if (this.device !== device) return;
      if (this.asked === wants) this.asked = undefined;
      this.renew();
    }), 'The picture could not go on once the film was ready');
    return true;
  }
  /** The pass of the picture's average, to be encoded once the march has said how many samples it shows. */
  private averaging(camera: CameraState, params: ProceduralGalaxyParams, obs: ObsState, w: number, h: number): NonNullable<FrameContext['average']> {
    const average = this.average!, { scene, frame } = this.body;
    const frames = flightFrames(galaxyScale(params), scene ? systemFrames(scene) : undefined);
    const pose = viewPose(camera, scene && frame ? { scene, frame, frames } : undefined);
    // What moves by itself with the scene's time is not followed: each such picture stands alone.
    const key = historyKey(`${this.modelRebuilds}|${this.lastParamsEpoch}|${this.lastLutKey}|`, obs);
    return (enc, timestampWrites) => {
      const [a, b, t] = this.dustVolume.rasterEntries().map(e => e.resource as GPUTextureView);
      average.prepare({ pose, frames, view: cameraViewKey(camera), key, samples: this.dustVolume.samples, all: DV_ACC_FRAMES, starts: this.dustVolume.starts, area: this.obsF32[28]! },
        this.recon, w, h, Math.ceil(w / 16) * 16, { obs: this.obsBuf!, scene: this.telescope!.input, raster: this.fgEmissionBuf!, tiles: this.tileCursorsBuf!,
          dust: [a!, b!, t!], through: this.body.through.createView(), dist: this.body.dist.createView() });
      average.encode(enc, timestampWrites);
    };
  }

  private createDisplayPipeline(device: GPUDevice) {
    this.displayCells = this.lease!.scope('Pipeline skyDisplayPipe cells', () => device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: this.skyShaderMod, entryPoint: 'vs_main' },
      fragment: { module: this.skyShaderMod, entryPoint: 'fs_cells', targets: [{ format: this.format }] },
    }));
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
    const body = PHYSICAL_CAMERA_PRESETS[preset];
    const aces = obs.tonemapMode ? obs.tonemapMode === 'filmic_aces' : !!body.lens || !!body.virtualCamera;
    const hdr = !this.owner.forceSdr && wantsExtended(this.highRangeMatches,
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
    previousOptics: FrameTelemetry | null = null,
    progressive = false,
  ): FrameTelemetry {
    this.renewed = false;
    obs = seenObs(params, camera, obs);
    if (obs.drawn) obs = { ...obs, preferHdrDisplay: false, displayGamut: 'srgb' };
    const t0 = performance.now();
    const w = Math.max(64, Math.floor(camera.width));
    const h = Math.max(64, Math.floor(camera.height));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    if (obs.darkMatter && obs.darkMatterExposure) {
      const kpc = Math.hypot(...cameraFrame(camera).eye)*galaxyScale(params);
      obs = {...obs, exposureProgram: 'M', exposureTimeSec: darkShutter(kpc), stackCount: 1};
    }

    this.pieces = null;
    this.dustVolume.frameSeconds = snapshot ? Infinity : this.frameSeconds;
    this.rebuildModelIfNeeded(params, paramsEpoch);
    if (this.modelRebuilds === 1 && !this.opticalFrame) { try { performance.mark('engine: stars and gas made'); } catch { /* No timeline here. */ } }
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
    if (!this.profiling) this.lastGpuPassTimings = null;
    else if (this.hasTimestampQuery && this.tsQuerySet && this.tsResolveBuf && this.tsRingReadBufs.length > 0) {
      const candidate = this.tsRingIndex % this.tsRingReadBufs.length;
      this.tsRingIndex = (candidate + 1) % this.tsRingReadBufs.length;
      if (!this.tsRingBusy[candidate]) {
        ringSlot = candidate;
      }
    }

    // The session knows which edits touch only the detector. A direct
    // frozen read can also reuse identical, fully converged optics.
    const view = obs.freezeDetectorNoise && !points && !snapshot && !collectDebug && !showCritCaustics
      ? cameraViewKey(camera) + JSON.stringify(obs) : '';
    const prior = this.opticalFrame;
    const repeat = prior && view && view === this.opticalView && !prior.dustAccumulating &&
      prior.modelRebuilds === this.modelRebuilds && !prior.hierarchy.spawnsThisFrame;
    this.holding = false;
    const idle = !this.owner.faults.active && prior && (previousOptics === prior || repeat) && (!scan || this.film) &&
      !obs.motionBlurStrength && !obs.shaderDebugMode &&
      obs.presentMode === 1 && this.frameCtx.width === w && this.frameCtx.height === h;
    // The canvas is touched only by what draws on it: a frame given up before that leaves the old picture there.
    const context = this.context;
    let shown: GPUTexture | undefined, view_: GPUTextureView | undefined;
    const canvas = () => view_ ??= (shown = context.getCurrentTexture()).createView();
    // A drawn mode reads the finished picture and writes the canvas itself. Until it has its marks the picture is shown.
    const byHand = obs.drawn && !this.owner.faults.passesOut.includes('drawn') && (this.drawn ??= new DrawnStage(this.device, import.meta.env.BASE_URL)).prepare(this.lastModelKey!, params, obs.drawn, this.format) ? this.drawn : undefined;
    const target = byHand ? () => byHand.picture(w, h, this.format) : canvas;
    // Every frame is the converged dust march (as a readback is) unless the
    // caller redraws until settled: the session refines over frames instead.
    this.dustVolume.converge = snapshot || !progressive;
    this.deferOptics = !snapshot && progressive;
    const dark = obs.darkMatter && !obs.shaderDebugMode;
    const { enc, stats, sfStats, cpuStages, tsMask, activeSplatCount } = dark && darkOnly(obs)
      ? this.encodeDarkFrame()
      : idle
      ? this.encodeDetectorFrame(prior, target, ringSlot >= 0, obs)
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
    this.lightShare = 1;
    this.frameSeconds = Infinity;
    this.dustVolume.converge = false;
    this.deferOptics = false;
    // What is laid over the finished picture goes under a drawing by hand, which draws from it, unless the camera's graph has it behind (graph/chain.ts).
    const over = (id: 'DarkMatter' | 'Numbers' | 'WorldMap' | 'Senses') => { if (byHand) { const o = obs.overlays ?? []; return o.includes('Drawing') && o.indexOf(id) > o.indexOf('Drawing'); } return false; };
    const hand = () => { if (byHand && !this.lack.none) { const guard = this.frameCtx.guard, draw = () => byHand.encode(enc, canvas(), camera, { ...settled(obs.drawn!), crossing: obs.artefactMode === 'none' ? undefined : obs.artefactMode, field: Math.min(1, obs.deepFieldDensity ?? .35), page: pageAsk(params, obs) }, { balls: this.body.frame?.balls, between: this.frameCtx.between }); if (guard) guard.run('drawn', draw); else draw(); } };
    const handFirst = (dark && over('DarkMatter')) || (!dark && (over('Numbers') || !!obs.worldMap && over('WorldMap') || !!obs.sense && over('Senses')));
    if (handFirst) hand();
    if (dark && !this.holding && !this.lack.none) {
      const guard = this.frameCtx.guard, draw = () => this.encodeDarkMatter(enc, handFirst ? canvas() : target(), params, camera, obs);
      if (darkOnly(obs) || !guard) draw();
      else if (!guard.skips('dark matter')) guard.run('dark matter', draw);
    }
    if (this.webDrawn && this.earlyWeb && !this.holding && !this.lack.none && !idle) {
      const { guard } = this.frameCtx, view = this.webDrawn, draw = () => this.earlyWeb!.encode(enc, target(), this.format, view, w, h);
      if (!guard) draw(); else if (!guard.skips('early web')) guard.run('early web', draw);
    }
    if (this.firstGas && !this.holding && !this.lack.none && !idle) {
      const { guard } = this.frameCtx, draw = () => this.firstGas!.encode(enc, target(), this.format, w, h, leaving(obs.web === 'flight' ? obs.webMoment : undefined));
      if (!guard) draw(); else if (!guard.skips('first gas')) guard.run('first gas', draw);
    }
    if (this.firstDrawn?.settings.sheet && !this.holding && !this.lack.none && !idle) {
      const { guard } = this.frameCtx, { settings, eye, waves } = this.firstDrawn, draw = () => this.firstLights.encodeSheet(enc, target(), this.format, settings, eye, waves);
      if (!guard) draw(); else if (!guard.skips('first light sheet')) guard.run('first light sheet', draw);
    }
    const counted = !this.holding && !this.lack.none && !dark && obs.numbers && !obs.shaderDebugMode && !scan;
    if (counted) {
      const { guard, cut } = this.frameCtx;
      const draw = () => {
        this.numbersPass ??= this.lease!.scope('Views of the numbers', () => new NumbersPass(this.device!, () => this.dustVolume.onReady?.()));
        this.numbersPass.encode(enc, handFirst ? canvas : target, this.format, this.dustVolume, { camera, obs, model: this.lastModelKey!, catalogue: data, kpcPerUnit: galaxyScale(params),
          whole: snapshot, cut: idle || !cut ? undefined : ms => cut('rest', ms, 0) });
      };
      if (!guard || idle) draw(); else if (!guard.skips('numbers')) guard.run('numbers', draw);
    }
    const map = obs.worldMap && worldPictures.get(this.owner), frame = this.body.frame, row = !this.holding && !this.lack.none && !dark && obs.worldMap && map && frame && this.flight && !obs.shaderDebugMode && !scan ? laidRow(frame, map, camera, this.flight, [w, h]) : null;
    if (row) {
      const guard = this.frameCtx.guard, draw = () => { this.mapPass ??= this.lease!.scope('Map of a world', () => new WorldMapPass(this.device!)); this.mapPass.encode(enc, handFirst ? canvas : target, this.format, map!, row, this.items.layer.dist); };
      if (!guard || idle) draw(); else if (!guard.skips('map of a world')) guard.run('map of a world', draw);
    }
    if (!this.holding && !this.lack.none && !dark && obs.sense && !obs.shaderDebugMode && !scan) {
      const guard = this.frameCtx.guard, draw = () => {
        if (obs.sense === 'night') {
          this.nightPass ??= this.lease!.scope('Night vision', () => new NightPass(this.device!, () => this.dustVolume.onReady?.()));
          this.nightPass.encode(enc, handFirst ? canvas : target, this.format, { obs, width: w, height: h, focalPx: cameraFocalPx(camera), arcsec2: renderGrid(params, camera, obs).solidAngleArcsec2, clock: this.body.scene?.time ?? 0n,
            flux: this.telescope!.result, packed: this.telescope!.packed, meter: this.autoExpStateBuf!, wide: !!this.body.scene && !obs.exposeForGalaxy });
          return;
        }
        this.sensePass ??= this.lease!.scope('Views by echo and laser', () => new SensePass(this.device!, () => this.dustVolume.onReady?.()));
        this.sensePass.encode(enc, handFirst ? canvas : target, this.format, { obs, frame: this.body.frame, way: this.items.layer.dist, through: this.items.layer.through, light: this.items.layer.light, highM: this.highM, clock: this.body.scene?.time ?? 0n, width: w, height: h });
      };
      if (!guard || idle) draw(); else if (!guard.skips('senses')) guard.run('senses', draw);
    }
    if (!handFirst) hand();

    if (ringSlot >= 0 && tsMask !== 0 && this.tsQuerySet && this.tsResolveBuf) {
      const dstBuf = this.tsRingReadBufs[ringSlot]!;
      enc.resolveQuerySet(this.tsQuerySet, 0, TIMESTAMP_QUERY_COUNT, this.tsResolveBuf, 0);
      enc.copyBufferToBuffer(this.tsResolveBuf, 0, dstBuf, 0, TIMESTAMP_FRAME_BYTES);
    }

    const whole = !this.holding && !this.lack.none && !this.dustAccumulating && !this.telescope?.pending && !stats.spawnsThisFrame, picture = this.keep;
    // The shaders of other telescopes and of film cameras come after the first picture, behind what this view still needs.
    if (!this.holding && !this.restAsked && !snapshot) {
      this.restAsked = true;
      const { device, format } = this;
      // Whatever fails here is made again, and judged, by the first frame that needs it.
      void warmLater(device).then(() => { if (this.device === device) return FilmPass.warmup(device, format); }).catch(() => {});
    }
    const viewNow = picture && shown && this.encoding !== 'pq' && !this.profiling && !this.owner.probeArea ? cameraViewKey(camera) + paramsEpoch : '';
    const kept = viewNow && picture!.wants(viewNow, whole) ? picture!.copy(this.device, enc, shown!, this.gamut, viewNow, whole) : null;

    this.inFlightGpuFrames++;
    if (!this.pieces) this.dustVolume.clock.apart();
    const { queue } = this.device, sound = this.frameSound(this.lease!), send = () => queue.submit([enc.finish()]);
    const pieces = this.pieces as FramePieces | null;
    if (pieces) pieces.send(send); else send();
    this.pieces = null;
    freeRetired(this.device);
    kept?.(sound);
    this.film?.pollMeter();
    const lease = this.lease!;
    const done = this.device.queue.onSubmittedWorkDone();
    const clock = this.dustVolume.clock;
    const march = this.dustVolume.takeFrameMarch();
    this.owner.sent = { kind: 'frame', passes: pieces?.sent ?? [idle ? 'detector' : 'dark matter'], joined: !pieces || !clock.splitRest };
    clock.track(done, 'frame', clock.estimate('frame'), march.pixels, march.band, sound);
    const timedPixels = this.dustVolume.timedPixels;
    if (this.sketch && !this.holding && this.lastModelKey === this.sketch.key) this.sketch.shown = true;
    const stands = !this.holding && !(this.sketch && this.lastModelKey === this.sketch.key) && !this.dustVolume.making;
    this.owner.submitted(done, !this.holding && !this.lack.none, stands && !this.lack.none);
    this.owner.shown = { scene: this.body.scene ? 'star system' : params.mergerActive ? 'merger' : 'galaxy', width: w, height: h,
      parts: [...this.body.shows('living') ? ['living planet'] as const : [], ...this.body.shows('hole') ? ['black hole'] as const : [], ...scan ? ['film'] as const : [], ...dark ? ['dark matter'] as const : []] };
    if (this.lack.none) this.owner.noPicture(this.lack.none);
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
          // The first march of the frame is timed whole, across its bands.
          if (capturedMask & (1 << 29)) clock.marchTimed(this.lastGpuPassTimings.subpasses.dustVolumeMs ?? 0, timedPixels);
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
      dustAccumulating: this.dustAccumulating && !(dark && darkOnly(obs)) || Boolean(counted && this.numbersPass?.pending) || Boolean(obs.sense && (obs.sense === 'night' ? this.nightPass : this.sensePass)?.pending) || Boolean(obs.drawn && this.drawn?.waiting),
      held: this.holding,
      stands,
      // Marks being made by hand ask for the next frame themselves.
      waiting: this.holding || this.dustVolume.waiting && !this.nearGroups.pending && !stats.spawnsThisFrame && !(obs.drawn && this.drawn?.waiting),
      unfinished: !!this.body.scene && this.body.partsWaited, preparing: this.bodiesComing > 0 || !!this.body.scene && this.body.tracing,
      opticsPending: this.holding || this.telescope?.pending,
      detectorOnly: Boolean(idle),
    };
    // A frame of dark matter alone leaves no optical image to develop again.
    if (dark && darkOnly(obs)) { this.opticalView = ''; this.opticalFrame = null; return telemetry; }
    if (this.holding) { this.opticalView = ''; this.opticalFrame = null; return telemetry; }
    this.opticalView = view;
    this.opticalFrame = this.renewed ? null : telemetry;
    return telemetry;
  }

  /**
   * The encoder of a frame that is one submit: kept light developed again, or dark matter alone. What the frame before left in the context would cut and
   * send that frame's encoder, which is finished: whoever draws after it, as a drawn mode does, was then refused.
   */
  private shortFrame(): GPUCommandEncoder {
    const device = this.device!, { enc, send } = splitEncoder(device, commands => device.queue.submit([commands])), ctx = this.frameCtx;
    ctx.cut = ctx.between = ctx.within = undefined;
    ctx.lack = this.lack = { none: '' };
    ctx.guard = this.owner.faults.guard((label, run) => this.lease!.scope(label, run), send);
    return enc;
  }

  /** Dark matter alone: it neither shines nor blocks, so no other pass runs. */
  private encodeDarkFrame(): ReturnType<RenderResources['encodeSingleDisplayFrame']> {
    const enc = this.shortFrame();
    return { enc, tsMask: 0, activeSplatCount: 0,
      stats: { activeL0: 0, activeL1: 0, activeL2: 0, residentBlocks: 0, maxBlocks: this.hierarchy.maxBlocks, cacheHits: 0,
        cacheMisses: 0, spawnsThisFrame: 0, visibleBricks: 0, culledBricks: 0 },
      sfStats: { baseStarCount: this.currentBaseStarCount, dynamicPrimCount: 0, activeOctreeLevels: 0, cachedCells: 0, cellHits: 0, cellMisses: 0 },
      cpuStages: { hierarchyMs: 0, starfieldMs: 0, uniformUploadMs: 0, lodSpawnCpuMs: 0, totalMs: 0 } };
  }

  /** The dark matter of the same scene, seen by the same camera, over the finished frame. */
  private encodeDarkMatter(enc: GPUCommandEncoder, target: GPUTextureView, params: ProceduralGalaxyParams, camera: CameraState, obs: ObsState) {
    const { darkMatterPlace: place, darkMatterClumps: clumps } = obs, web = darkSettings(obs).web;
    // The clumps live in the scene's one octree, so they are drawn again when it is.
    const model = JSON.stringify(params), key = [model, place, clumps, web].join('/');
    if (this.darkTree?.model !== model) this.darkTree = { model, tree: new VtTree() };
    const tree = this.dustVolume.vt?.sceneTree ?? this.darkTree.tree;
    if (this.darkScene?.key !== key || this.darkScene.tree !== tree)
      this.darkScene = { key, tree, scene: buildDarkScene(params, { place, clumps, web, tree }) };
    this.darkPass ??= this.lease!.scope('Dark matter view', () => new DarkMatterPass(this.device!));
    this.darkPass.encode(enc, target, this.format, this.darkScene.scene, camera, obs, darkOnly(obs));
  }

  private encodeDetectorFrame(previous: FrameTelemetry, target: () => GPUTextureView, timed: boolean, obs: ObsState) {
    const start = performance.now();
    let reweighted = false;
    const enc = this.shortFrame();
    const ctx = this.frameCtx;
    ctx.displayTarget = target;
    ctx.tsOn = timed;
    if (this.film) {
      this.film.reprocess(enc, ctx.telescope!.scene, target, {
        metering: obs.meteringMode, developmentMin: obs.filmDevelopmentMin, temperatureC: obs.filmTemperatureC,
      }, this.filmTimestamps(timed));
    } else {
      // The reduction consumes its histogram. Go on towards that reading until
      // a new pattern requires both passes on the retained optical image.
      const ae = this.autoExpUniF32;
      const pattern = meterPattern(obs, ae[0]! >= 7);
      reweighted = this.lastAutoExpEnabled;
      if (reweighted) {
        const again = pattern !== ae[1];
        ae[1] = pattern;
        ae[4] = this.lightShare;
        this.device!.queue.writeBuffer(this.autoExpUniformBuf!, 0, ae);
        if (again) autoExposurePass.encode(enc, ctx);
        else {
          const pass = enc.beginComputePass({ timestampWrites: ctx.timestampWrites(18, timed) });
          pass.setPipeline(this.autoExpAdaptPipe!);
          pass.setBindGroup(0, this.autoExpAdaptBg!);
          pass.dispatchWorkgroups(1);
          pass.end();
        }
        lookPass.encode(enc, ctx);
      }
      composeDisplayPass.encode(enc, ctx);
    }
    const totalMs = performance.now() - start;
    return {
      enc, stats: previous.hierarchy, sfStats: previous.starfield,
      activeSplatCount: previous.activeSplatCount, tsMask: !timed ? 0 : this.film ? 1 << 14 : (1 << 16) | (reweighted ? 1 << 18 | Number(this.lookPass.active) << 15 : 0),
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

    await this.filmFetched(obs);
    this.lease!.check();
    const dev = this.device;
    if (cameras.length > Math.min(100000, dev.limits.maxBufferSize / TIMESTAMP_STRIDE_BYTES)) {
      throw new RangeError('Camera sequence exceeds the benchmark readback budget');
    }
    const firstCam = cameras[0]!;
    const w = Math.max(64, Math.floor(firstCam.width));
    const h = Math.max(64, Math.floor(firstCam.height));
    const warmupFrames = Math.max(2, opts?.warmupFrames ?? 8);

    this.rebuildModelIfNeeded(params);
    this.dustVolume.setShafts(obs.dustShafts ?? 0);
    this.ensureViewportBuffers(w, h);

    const benchTargetTex = dev.createTexture({
      label: 'bench target',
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
        () => benchTargetView,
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
          label: 'bench, read',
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
        this.encodeSingleDisplayFrame(params, camF, obs, () => benchTargetView, false, false, useTs);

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
    if (!this.device || !this.cullCountPipe || !this.rasterTilesPipe) {
      throw new Error('WebGPU device not initialised for linear parity readback');
    }
    this.lastModelKey = '';
    this.lastParamsEpoch = -1;
    this.lastLutKey = '';
    const w = Math.floor(fix.camera.width);
    const h = Math.floor(fix.camera.height);
    const { tilesX, tilesY, numTiles, halfW, halfH } = this.ensureViewportBuffers(w, h);

    const splatCopy = new Uint8Array(new ArrayBuffer(fix.splatsBytes.byteLength));
    splatCopy.set(fix.splatsBytes);
    sanitiseSplats(new Float32Array(splatCopy.buffer), fix.numSplats, this.owner.notice);
    this.clusters = new ClusterFrame(new Float32Array(splatCopy.buffer));
    this.ensureSplatBuffers(fix.numSplats + this.clusters.members.capacity);
    const resCopy = new Uint8Array(new ArrayBuffer(fix.residualsBytes.byteLength + this.clusters.members.capacity * SPLAT_RESIDUAL_FLOATS * 4));
    resCopy.set(fix.residualsBytes);

    this.device.queue.writeBuffer(this.splatsBuf!, 0, splatCopy);
    retire(this.device, this.residualsBuf);
    this.residualsBuf = this.residuals(Math.max(1, resCopy.byteLength / (SPLAT_RESIDUAL_FLOATS * 4)));
    this.invalidateBindGroups();
    this.device.queue.writeBuffer(this.residualsBuf, 0, resCopy);
    this.residualsDirtyFromFixture = true;
    const ones = new Float32Array(new ArrayBuffer(fix.numSplats * 4));
    ones.fill(1.0);
    this.weightBuffer = undefined;
    this.device.queue.writeBuffer(this.lodWeightsBuf!, 0, ones);
    this.dustVolume.markInputsChanged();

    // Raw parity fixtures (Mode 0) and physical fixture probes keep their literal input geometry.
    const dummyParams = { seed } as ProceduralGalaxyParams;
    const linearObs: ObsState = {
      ...fix.obs,
      presentMode: fix.rasterMode ? 2 : 0,
      enableDeepField: false,
      enableForegroundStars: false,
      cirrusStrength: 0,
      enableLensing: false,
      volumetricScattering: 0,
      godRayStrength: 0,
    };
    this.lodWeightsCpu.fill(1, 0, fix.numSplats);
    const activeSlots = this.writeObsAndLutBuffers(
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
      label: 'flux, read',
      size: readBytes,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    });

    const enc = this.device.createCommandEncoder();
    const ctx = this.prepareFrameContext(
      activeSlots,
      tilesX,
      tilesY,
      numTiles,
      halfW,
      halfH,
      w,
      h,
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
  /**
   * One readback at a time: a converging capture waits between its march
   * submits and keeps the frame context and dust state until it is read.
   * The first starts at once, inside the caller's error scope.
   */
  renderSceneLinearReadback(...args: Parameters<RenderResources['sceneLinearReadback']>): Promise<Float32Array> {
    const start = () => {
      this.readbacks++;
      const run = this.sceneLinearReadback(...args);
      void run.then(() => this.readbacks--, () => this.readbacks--);
      return run;
    };
    const run = this.readbacks ? this.readbackQueue.then(start, start) : start();
    this.readbackQueue = run.catch(() => undefined);
    return run;
  }

  private async sceneLinearReadback(
    params: ProceduralGalaxyParams,
    camera: CameraState,
    obs: ObsState,
    stage: LinearSceneStage = 'scene',
    geometryPolicy: CameraGeometryPolicy = 'literal',
    points?: PointSourceBuffer,
  ): Promise<Float32Array> {
    obs = seenObs(params, camera, obs);
    if (!isTauStage(stage) && stage !== 'emissionNoDust' && stage !== 'lineHa' && stage !== 'lineHaObserved' &&
        stage !== 'scene' && stage !== 'raster' && stage !== 'optics' && stage !== 'calibrated') {
      throw new RangeError(`Unknown linear readback stage: ${stage}`);
    }
    if (
      !this.device ||
      !this.lodPipe ||
      !this.cullCountPipe ||
      !this.rasterTilesPipe
    ) {
      throw new Error('WebGPU device not initialised for full-scene linear readback');
    }

    if (this.bodiesAsked) { await this.bodiesAsked; await this.body.whole(); this.lease!.check(); }
    await this.filmFetched(obs);
    this.lease!.check();
    const w = Math.max(32, Math.floor(camera.width));
    const h = Math.max(32, Math.floor(camera.height));
    const linearSceneObs: ObsState = {
      ...obs,
      presentMode: 2,
      viewSurveyMode: stage === 'calibrated' ? obs.viewSurveyMode : 'mode_a',
      shaderDebugMode: 0,
      // Case-B Hα, Hβ and Hγ, one per channel, each at its own wavelength.
      ...(stage === 'lineHa' || stage === 'lineHaObserved' ? {
        bandWavelengthsUm: lineTapWavelengthsUm(obs.redshiftZ),
        surveyPreset: 'custom_lambda' as const,
      } : {}),
      ...(stage === 'emissionNoDust' || stage === 'lineHa' ? { enableDust: false } : {}),
    };

    // Warm-up hierarchy spawns (up to 3 passes) so L0..L2 children are fully resident
    this.rebuildModelIfNeeded(params);
    const data = this.currentData!;
    if (this.flowSpecs.length) {
      // A capture holds the flows it was asked for: their pieces and kernels first.
      this.dustVolume.setShafts(obs.dustShafts ?? 0);
      this.ensureViewportBuffers(w, h);
      this.ensureBindGroups();
      this.dustVolume.flows.set(this.flowSpecs, galaxyScale(params));
      await Promise.all([this.dustVolume.flows.ready(), this.dustVolume.prepareFlows()]);
      this.lease!.check();
    }
    await Promise.all([this.dustVolume.prepareCarried(), this.dustVolume.prepareStudy()]);
    const camLocal = this.nearFlows(resolveCameraGeometry({ ...camera, width: w, height: h }, geometryPolicy, data.structureCtx.anchors));
    this.dustVolume.setShafts(obs.dustShafts ?? 0);
    const { tilesX, tilesY, numTiles, halfW, halfH } = this.ensureViewportBuffers(w, h);
    const macroAndLodSlots = data.count + this.hierarchy.childPoolCapacity;
    let activeTotalSlots = macroAndLodSlots;
    for (let warm = 0; warm < 3; warm++) {
      const { tasks } = this.hierarchy.update(camLocal, this.lodWeightsCpu, false);
      const baseStarEnd = macroAndLodSlots + this.currentBaseStarCount;
      this.starfield.past = this.body.starBend?.past ?? 0;
      const sfStats = this.starfield.updateDynamicOctree(
        camLocal,
        this.dynamicStarsCpu,
        this.lodWeightsCpu,
        baseStarEnd,
        this.dynamicCap,
        false, undefined, USE_GAS_FIELD ? projectedFraction(camLocal) : 0,
      );
      this.uploadDynamicSuffix(baseStarEnd, sfStats);
      activeTotalSlots = baseStarEnd + sfStats.dynamicPrimCount;
      if (!this.clusters.sources.length) this.uploadPopulationWeights(macroAndLodSlots, activeTotalSlots);
      this.dustVolume.markInputsChanged();
      this.ensureProjected(activeTotalSlots);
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

    activeTotalSlots = this.writeObsAndLutBuffers(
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
    this.ensureProjected(activeTotalSlots);
    this.ensureBindGroups();
    // The brick tree builds a new scene asynchronously (its gas maps): a
    // capture marches the scene it was asked for.
    await this.dustVolume.whenBuilt(!!this.body.scene);
    this.lease!.check();
    // Only now is it known which stored flows the tree can hold.
    const flows = this.dustVolume.flows;
    if (flows.active) flows.upload(this.device.queue, this.splatsBuf!, this.lodWeightsBuf!, this.lodWeightsCpu, activeTotalSlots - flows.slots, camLocal);

    const linTex = isTauStage(stage) ? null : this.device.createTexture({
      label: 'linear picture',
      size: [w, h, 1],
      format: 'rgba32float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
    const bytesPerRow = Math.ceil((w * 16) / 256) * 256;
    const readBuf = this.device.createBuffer({
      label: 'linear picture, read',
      size: bytesPerRow * h,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    });

    const optics = stage === 'optics' || stage === 'calibrated';
    if (optics) {
      this.telescope!.prepare(
        {
          pixelScaleArcsec: renderGrid(params, camLocal, obs).pixelScaleArcsec * (this.opticalCamera.finder ?? 1),
          farWings: obs.farWings,
          camera: this.opticalCamera,
          survey: { id: obs.surveyPreset, bandIds: obs.bandIds, wavelengthsUm: resolveBandWavelengthsUm(linearSceneObs) },
        },
        points,
        obs.artefactMode === 'ghost',
      );
      this.setPlaneFormat();
    }

    let enc = this.device.createCommandEncoder();
    const ctx = this.prepareFrameContext(
      activeTotalSlots,
      tilesX,
      tilesY,
      numTiles,
      halfW,
      halfH,
      w,
      h,
      false,
    );
    if (optics) ctx.telescope = this.telescope!;
    // A capture is the converged dust march: every accumulated frame at once,
    // in submits within the GPU budget, waiting for each before the next.
    const graph = linTex ? linearGraph : fixtureGraph;
    if (linTex) {
      ctx.linearTarget = linTex;
      ctx.linearReadback = { buffer: readBuf, bytesPerRow };
      ctx.runAutoExposure = !!obs.exposureProgram && stage === 'calibrated';
    } else {
      // The raw raster stores accum_tau_v in w, before scattering and optics.
      ctx.fixtureReadback = { buffer: readBuf, bytes: w * h * 16 };
    }
    ctx.deferDust = true;
    const lack = ctx.lack = { none: '' };
    this.dustVolume.converge = true;
    try {
      graph.execute(enc, ctx, { through: dustVolumePass.name });
    } finally {
      this.dustVolume.converge = false;
    }
    const dev = this.device;
    const clock = this.dustVolume.clock;
    try {
      // The first submit also carries the passes before the march and the deposit.
      let kind: 'deposit' | 'march' = 'deposit';
      let group = this.dustVolume.takeFrameMarch();
      while (this.dustVolume.pendingGroups) {
        dev.queue.submit([enc.finish()]);
        const done = dev.queue.onSubmittedWorkDone();
        clock.track(done, kind, clock.estimate(kind) + group.pixels * clock.msPerPixel, group.pixels, group.band);
        await done;
        this.lease!.check();
        kind = 'march';
        enc = dev.createCommandEncoder();
        const next = enc;
        group = this.lease!.scope('Dust march', () => this.dustVolume.encodeGroup(next));
      }
      this.lease!.scope('Readback frame', () => graph.execute(enc, ctx, { after: dustVolumePass.name }));
      if (lack.none) throw new Error(`No measurement: pass '${lack.none}' is left out after an error`);
      dev.queue.submit([enc.finish()]);
      freeRetired(dev);
      clock.apart();
      clock.track(dev.queue.onSubmittedWorkDone(), 'frame', clock.estimate('frame'), group.pixels, group.band);
    } catch (error) {
      readBuf.destroy();
      linTex?.destroy();
      throw error;
    }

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

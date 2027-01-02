import { RebuiltBuffers } from '../memory/rebuilt.gpu';
import { MatterBuffers, PRIMITIVE_ROWS } from './matter-stage.gpu';
import { lateRoomBytes } from '../debug-picture/rows/places';
import { PointPlaces } from './point-places';
import { attempt, failed, succeeded, type Result } from '../../../core/result';
import { drawsByProcessor, makesOnChip } from '../gpu/processor';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { profileMs } from '../../../core/tape/profile';
import { mark } from '../../../core/tape/start';
import { heard } from '../../../core/workers/spawn';
import type { Answer } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import { VT_INTERIOR } from '../../../universe/web/lattice';
import { cameraFocalPx, cameraViewKey } from '../camera/flight/state';
import type { FrameLight } from '../debug-picture/light';
import { FlatTime } from '../debug-picture/time.gpu';
import type { FlatView } from '../debug-picture/view';
import { BatchLog, tileOrder, unsoundOf, wholeNumbers } from './batch-log';
import { MatterViews } from './matter-views';
import type { FlatFrame, Hosts } from '../frame/hosts';
import { retire } from '../gpu/memory/retired.gpu';
import { compiled, computePipeline, renderPipeline } from '../gpu/pipelines.gpu';
import { bandsKey, type Channels } from './bands';
import type { FlatScene } from '../debug-picture/scene';
import type { AirSpace } from '../volume/air/part';
import type { LuminousSpace } from '../volume/scene/radiance';
import { missedLight } from './missed-light';
import { DEFAULT_METER, NEUTRAL_FILM, type Exposure, type NeutralFilmRecord } from './camera';
import { Collector } from './collect';
import { galaxyPart } from '../volume/galaxies/part';
import { makeMeanPipes, MEAN_PIPELINES, type MeanPipes } from './within-pixel/pipes.gpu';
import type { HitKind } from './within-pixel/hit-code';
import { PixelMeans } from './within-pixel/pass.gpu';
import { readPixelLight } from './pixel-light.gpu';
import { VolumeFills, type PartFill } from './volume-fills.gpu';
import { outshinesEveryGalaxyWm2Sr } from '../level/day-sky';
import { finerRooms, NO_FINER, SKY_FROM_M, skySlots } from '../volume/kept-sky/volume';
import { GALAXY_HOOK } from '../volume/galaxies/part';
import { SkyPassage, type SkyWay } from '../volume/kept-sky/passage';
import { SkyKeeper, type SkyFrame } from '../volume/kept-sky/keeper.gpu';
import { keptSkyPart } from '../volume/kept-sky/part';
import { VolumeMeasures, type PartMeasure } from './volume-measures.gpu';
import { NebulaMaps } from '../volume/nebulae/maps.gpu';
import { seenNebulae } from './galaxy';
import { SURFACE_HIT_FLOATS, type BodyShaderPart, type LightScene, type VolumeShaderPart } from './contract';
import { rayReading, type LightMode } from './mode';
import {
  binUniformWords,
  COMPOSE_UNIFORM_BYTES,
  composeUniformWords,
  type LiveRays,
  type PixelRect,
  createPackArenas,
  type PackArenas,
  defaultViewRows,
  METER_WORDS,
  packLightMatter,
  HISTORY_PIXEL_BYTES,
  RADIANCE_PIXEL_BYTES,
  reprojectUniformWords,
  type PlainSeaPlace, type RimPlace, rimOf, resolveUniformWords,
  type PackedMatter,
} from './pack';
import { type Change, apart, covers, RenewedPlaces, sharePx } from './renew';
import { useOnce, type FirstUse } from './first-use.gpu';
import { TileLists } from './tile-lists.gpu';
import { WallTime, type Mark } from './wall-time.gpu';
import type { FlightFrames } from '../../../core/physics/frames/flight';
import type { ShownWatch } from './shown/watch.gpu';
import { EyeJumps, EyeLeaps, reprojectTransform, snapshotCamera, type CameraSnap } from './reproject';
import { BodyPrograms, bodiesHeld, matterKind, type Body, type DrawnBody } from './bodies';
import { CORNERS_KEY, plainSea } from '../waters/plain';
import { binCode, composeCode, exposeCode, exposeUniformWords, reprojectCode, resolveCode, newHitsCode, screenCode, screenColourMatrix, oneCodeWm2Sr } from './shader-code';
import {
  computeBinLayout,
  exactTilesPerSlice,
  LIGHT_ROUNDS,
  liveRaysPerFrame,
  raySweeps,
  type RaySweep,
  raysPerTile,
  PLACE,
  tileSpread,
  batchLabel,
  TileBatch,
  finenessOf,
  tilesUnder,
  type TileArea,
  type SentTiles,
  MAX_TILES_PER_SLICE,
  METER_GROUP_PX,
  BIN_TOTAL_WORDS,
  CUT_PIXEL_AT,
  MEAN_RAYS_AT,
  raysLeftAt,
  TAIL_WORDS,
  PULL_LEVELS,
  pullPieces,
  pullSizes,
  pullWords,
  coverSweeps,
  FrameFill,
  lightLost,
  MOST_SENDINGS,
  planBinDispatches,
  planComposeDispatches,
  planRowDispatches,
  SPACE_PIXEL_BYTES,
  spaceBytes,
  UNIFORM_ALIGN_BYTES,
  WORKGROUP_1D,
  WORKGROUP_2D,
  type BinLayout,
  type LightLost,
  type BinPlan,
  type ComposeChunk,
  type DispatchChunk,
} from './work-bounds';

export { MAX_TILES_PER_SLICE };

const OWN_PARTS: readonly VolumeShaderPart[] = [galaxyPart];

const DEEP: ReadonlySet<number> = new Set(OWN_PARTS.filter(({ space }) => space === 'deep').map(({ hookId }) => hookId));
const MEASURES: readonly PartMeasure[] = OWN_PARTS.flatMap(part => part.measure ? [{ hookId: part.hookId, ...part.measure }] : []);
const FILLS: readonly PartFill[] = OWN_PARTS.flatMap(part => part.fill ? [{ hookId: part.hookId, ...part.fill }] : []);
const entriesOf = ({ piece, sum, blend }: PartMeasure) => [piece, sum, blend];
export const LIGHT_COMPUTE_PIPELINES = 23 + MEAN_PIPELINES + MEASURES.flatMap(entriesOf).length;

// source: OURS, what was new when the rays of the whole frame began again, the first of these that had changed
const RESTART_COUNTS = { eye: 'lightRestartsByEye', program: 'lightRestartsByProgram', matter: 'lightRestartsByMatter', ground: 'lightRestartsByGround', choice: 'lightRestartsByChoice', rest: 'lightRestartsByRest' } as const;
type Restart = keyof typeof RESTART_COUNTS;
const RESTARTS = Object.keys(RESTART_COUNTS) as Restart[];

// source: OURS, the largest change of a number of the view, as a share of it: some 1e-12 is rounding, more is an eye that moved
export function keyStep(before: string, now: string): number {
  const old = before.split('/'), parts = now.split('/');
  if (old.length !== parts.length) return 1;
  return Math.max(...parts.map((part, i) => {
    if (part === old[i]) return 0;
    const a = Number(old[i]), b = Number(part);
    return Number.isFinite(a) && Number.isFinite(b) ? Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b)) : 1;
  }));
}

export type ScreenFault = { readonly kind: 'screen'; readonly message: string };
const fault = (cause: unknown): ScreenFault => ({ kind: 'screen', message: 'Could not present light. ' + String(cause) });

export interface GpuSurfaceHitTarget {
  readonly width: number;
  readonly height: number;
  readonly strideFloats: typeof SURFACE_HIT_FLOATS;
  readonly buffer: GPUBuffer;
  readonly hasPriorHits?: boolean;
  readonly turn?: number;
  readonly kind?: HitKind;
  markWritten(): void;
  // source: OURS, what was laid is shown from here on; until then the hits before it stand
  take?(): void;
}

export interface SurfaceHitEncodeStep {
  readonly target: GpuSurfaceHitTarget;
  readonly encoder: GPUCommandEncoder;
  readonly volumes?: { readonly buffer: GPUBuffer; first(key: string): number };
  note?(after: string, marks?: GPUTexture): void;
}

export type GpuVolumeShaderPart = BodyShaderPart;

export interface GpuRadianceTarget {
  readonly width: number;
  readonly height: number;
  readonly bands: Bands;
  readonly channels: Channels;
  readonly buffer: GPUBuffer;
  readonly bytes: number;
  readonly focalPx: number;
  readonly matter?: PackedMatter;
  readonly viewKey?: string;
  readonly swept?: boolean;
  readonly solid?: boolean;
}

export interface GpuScreenTarget {
  readonly width: number;
  readonly height: number;
  readonly buffer: GPUBuffer;
  readonly meter: GPUBuffer;
}

export interface GpuCameraStep {
  readonly encoder: GPUCommandEncoder;
  readonly exposure: Exposure;
  readonly film: NeutralFilmRecord;
  readonly mode: LightMode;
  readonly meter: GPUBuffer;
}

export interface GpuCameraChain<Optical = GpuRadianceTarget, Signal = Optical, Developed = Signal> {
  optics(scene: GpuRadianceTarget, step: GpuCameraStep): Answer<Optical>;
  sensor(image: Optical, step: GpuCameraStep): Answer<Signal>;
  film(signal: Signal, step: GpuCameraStep): Answer<Developed>;
  look(image: Developed, step: GpuCameraStep): Answer<GpuScreenTarget>;
  takes?(scene: GpuRadianceTarget): boolean;
  holds?(scene: GpuRadianceTarget, step: GpuCameraStep): boolean;
  readonly waiting?: boolean;
  readonly turn?: number;
}

type BufferUse = 'uniform' | 'dynamic-uniform' | 'read' | 'write';
const USES = {
  compose: ['dynamic-uniform', 'read', 'read', 'read', 'write', 'read', 'write', 'read', 'read'],
  resolve: ['dynamic-uniform', 'read', 'read', 'write', 'write', 'write', 'read', 'read'],
  newHits: ['dynamic-uniform', 'read', 'read', 'write', 'write', 'write', 'read', 'write', 'read'],
} as const satisfies Record<string, FirstUse['uses']>;
const BUFFER_TYPES: Readonly<Record<BufferUse, GPUBufferBindingType>> = {
  uniform: 'uniform',
  'dynamic-uniform': 'uniform',
  read: 'read-only-storage',
  write: 'storage',
};

function layoutOf(
  device: GPUDevice,
  label: string,
  visibility: GPUShaderStageFlags,
  uses: readonly BufferUse[],
) {
  const group = device.createBindGroupLayout({
    label,
    entries: uses.map((use, binding) => ({
      binding,
      visibility,
      buffer: {
        type: BUFFER_TYPES[use],
        ...(use === 'dynamic-uniform' ? { hasDynamicOffset: true } : {}),
      },
    })),
  });
  return { group, pipeline: device.createPipelineLayout({ label, bindGroupLayouts: [group] }) };
}

function groupOf(
  device: GPUDevice,
  layout: GPUBindGroupLayout,
  buffers: readonly GPUBuffer[],
  dynamicUniformBytes?: number,
): GPUBindGroup {
  return device.createBindGroup({
    layout,
    entries: buffers.map((buffer, binding) => ({
      binding,
      resource: binding === 0 && dynamicUniformBytes !== undefined
        ? { buffer, offset: 0, size: dynamicUniformBytes }
        : { buffer },
    })),
  });
}

export interface CapturedPass { readonly name: string; readonly entry: string; readonly code: string; readonly bindings: readonly string[] }

interface ScreenPipelines {
  readonly layouts: Readonly<Record<'bin' | 'reproject' | 'compose' | 'resolve' | 'newHits' | 'expose' | 'present' | 'measure', GPUBindGroupLayout>>;
  // source: MEASURED, the first visit of a build to Mars on the chip (2 January 2027, b52520b13e): the program of the galaxies took 4.2 s of the browser and that which measures them 3.6, and no light was shown before both stood. What lights ground, bodies and stars is a fifth of it and stands first
  readonly galaxies: () => Promise<GPUComputePipeline | undefined>;
  readonly measures: () => Promise<readonly GPUComputePipeline[] | undefined>;
  readonly binClearMeta: GPUComputePipeline;
  readonly binClearSlots: GPUComputePipeline;
  readonly binProject: GPUComputePipeline;
  readonly binCountWide: GPUComputePipeline;
  readonly binAllocTiles: GPUComputePipeline;
  readonly binAllocPixels: GPUComputePipeline;
  readonly binScatterDirect: GPUComputePipeline;
  readonly binScatterWide: GPUComputePipeline;
  readonly binAccumSlices: GPUComputePipeline;
  readonly binFinalizePixels: GPUComputePipeline;
  readonly reproject: GPUComputePipeline;
  readonly renew: GPUComputePipeline;
  readonly compose: GPUComputePipeline;
  readonly resolve: GPUComputePipeline;
  readonly pullTiles: GPUComputePipeline;
  readonly pullUp: GPUComputePipeline;
  readonly pushDown: GPUComputePipeline;
  readonly newHits: GPUComputePipeline;
  readonly meterClear: GPUComputePipeline;
  readonly meterBins: GPUComputePipeline;
  readonly meterSolve: GPUComputePipeline;
  readonly developScreen: GPUComputePipeline;
  readonly means: MeanPipes;
  readonly present: GPURenderPipeline;
}

const GALAXIES = 'Compose light tiles with galaxies';
async function galaxiesOn(device: GPUDevice, { group, pipeline: layout }: ReturnType<typeof layoutOf>): Promise<GPUComputePipeline | undefined> {
  const module = device.createShaderModule({ label: GALAXIES, code: composeCode(OWN_PARTS, 'deep') });
  const built = await computePipeline(device, GALAXIES, { label: 'Compose light tiles', layout, compute: { module, entryPoint: 'composeTile' } });
  if (!built.ok) return undefined;
  await useOnce(device, [{ label: GALAXIES, pipeline: built.value, layout: group, uses: USES.compose, uniformBytes: UNIFORM_ALIGN_BYTES }]);
  mark('program ready: galaxies');
  return built.value;
}
async function measuresOn(device: GPUDevice, layout: GPUPipelineLayout): Promise<readonly GPUComputePipeline[] | undefined> {
  const built = await compiled(MEASURES.flatMap(measure => {
    const module = device.createShaderModule({ label: 'Measure volumes', code: measure.modules.join('\n') });
    return entriesOf(measure).map(entryPoint => computePipeline(device, 'Measure volumes ' + entryPoint, { label: 'Measure volumes', layout, compute: { module, entryPoint } }));
  }));
  return built.ok ? built.value : undefined;
}

export async function openScreen(
  device: GPUDevice,
  format: GPUTextureFormat,
): Promise<Result<LightScreen, ScreenFault>> {
  const modules = attempt(() => ({
    bin: device.createShaderModule({ label: 'Bin light tiles', code: binCode() }),
    reproject: device.createShaderModule({ label: 'Reproject light radiance', code: reprojectCode() }),
    compose: device.createShaderModule({ label: 'Compose light tiles', code: composeCode([], 'deep') }),
    resolve: device.createShaderModule({ label: 'Resolve light radiance', code: resolveCode(plainSea) }),
    newHits: device.createShaderModule({ label: 'Show new hits', code: newHitsCode(plainSea) }),
    expose: device.createShaderModule({ label: 'Expose light radiance', code: exposeCode() }),
    present: device.createShaderModule({ label: 'Read radiance', code: screenCode() }),
    measureLayout: layoutOf(device, 'Measure volumes', GPUShaderStage.COMPUTE, ['uniform', 'write']),
    binLayout: layoutOf(device, 'Bin light tiles', GPUShaderStage.COMPUTE, ['dynamic-uniform', 'read', 'read', 'read', 'write', 'write', 'write', 'write']),
    reprojectLayout: layoutOf(device, 'Reproject light radiance', GPUShaderStage.COMPUTE, ['dynamic-uniform', 'read', 'read', 'read', 'write']),
    composeLayout: layoutOf(device, 'Compose light tiles', GPUShaderStage.COMPUTE, USES.compose),
    resolveLayout: layoutOf(device, 'Resolve light radiance', GPUShaderStage.COMPUTE, USES.resolve),
    newHitsLayout: layoutOf(device, 'Show new hits', GPUShaderStage.COMPUTE, USES.newHits),
    exposeLayout: layoutOf(device, 'Expose light radiance', GPUShaderStage.COMPUTE, ['dynamic-uniform', 'read', 'write', 'write']),
    means: makeMeanPipes(device),
    presentLayout: layoutOf(device, 'Read radiance', GPUShaderStage.FRAGMENT, ['read', 'read', 'uniform']),
  }), fault);
  if (!modules.ok) return modules;
  const m = modules.value;
  mark('light programs asked');
  const pipes = await compiled([
    computePipeline(device, 'Clear bin metadata', { label: 'Clear bin metadata', layout: m.binLayout.pipeline, compute: { module: m.bin, entryPoint: 'binClearMeta' } }),
    computePipeline(device, 'Clear point slots', { label: 'Clear point slots', layout: m.binLayout.pipeline, compute: { module: m.bin, entryPoint: 'binClearSlots' } }),
    computePipeline(device, 'Project light primitives', { label: 'Project light primitives', layout: m.binLayout.pipeline, compute: { module: m.bin, entryPoint: 'binProject' } }),
    computePipeline(device, 'Count wide primitives', { label: 'Count wide primitives', layout: m.binLayout.pipeline, compute: { module: m.bin, entryPoint: 'binCountWide' } }),
    computePipeline(device, 'Allocate tile lists', { label: 'Allocate tile lists', layout: m.binLayout.pipeline, compute: { module: m.bin, entryPoint: 'binAllocTiles' } }),
    computePipeline(device, 'Allocate pixel point slots', { label: 'Allocate pixel point slots', layout: m.binLayout.pipeline, compute: { module: m.bin, entryPoint: 'binAllocPixels' } }),
    computePipeline(device, 'Scatter direct primitives', { label: 'Scatter direct primitives', layout: m.binLayout.pipeline, compute: { module: m.bin, entryPoint: 'binScatterDirect' } }),
    computePipeline(device, 'Scatter wide primitives', { label: 'Scatter wide primitives', layout: m.binLayout.pipeline, compute: { module: m.bin, entryPoint: 'binScatterWide' } }),
    computePipeline(device, 'Accumulate coalesced slices', { label: 'Accumulate coalesced slices', layout: m.binLayout.pipeline, compute: { module: m.bin, entryPoint: 'binAccumSlices' } }),
    computePipeline(device, 'Finalize pixel point slots', { label: 'Finalize pixel point slots', layout: m.binLayout.pipeline, compute: { module: m.bin, entryPoint: 'binFinalizePixels' } }),
    computePipeline(device, 'Reproject light radiance', { label: 'Reproject light radiance', layout: m.reprojectLayout.pipeline, compute: { module: m.reproject, entryPoint: 'reprojectPicture' } }),
    computePipeline(device, 'Renew light radiance', { label: 'Renew light radiance', layout: m.reprojectLayout.pipeline, compute: { module: m.reproject, entryPoint: 'renewPicture' } }),
    computePipeline(device, 'Compose light tiles', { label: 'Compose light tiles', layout: m.composeLayout.pipeline, compute: { module: m.compose, entryPoint: 'composeTile' } }),
    computePipeline(device, 'Resolve light radiance', { label: 'Resolve light radiance', layout: m.resolveLayout.pipeline, compute: { module: m.resolve, entryPoint: 'resolvePicture' } }),
    computePipeline(device, 'Take light in squares', { label: 'Take light in squares', layout: m.resolveLayout.pipeline, compute: { module: m.resolve, entryPoint: 'pullTiles' } }),
    computePipeline(device, 'Widen squares of light', { label: 'Widen squares of light', layout: m.resolveLayout.pipeline, compute: { module: m.resolve, entryPoint: 'pullUp' } }),
    computePipeline(device, 'Lay light from wide squares', { label: 'Lay light from wide squares', layout: m.resolveLayout.pipeline, compute: { module: m.resolve, entryPoint: 'pushDown' } }),
    computePipeline(device, 'Show new hits', { label: 'Show new hits', layout: m.newHitsLayout.pipeline, compute: { module: m.newHits, entryPoint: 'showNewHits' } }),
    computePipeline(device, 'Clear light meter', { label: 'Clear light meter', layout: m.exposeLayout.pipeline, compute: { module: m.expose, entryPoint: 'meterClear' } }),
    computePipeline(device, 'Meter light bins', { label: 'Meter light bins', layout: m.exposeLayout.pipeline, compute: { module: m.expose, entryPoint: 'meterBins' } }),
    computePipeline(device, 'Solve light exposure', { label: 'Solve light exposure', layout: m.exposeLayout.pipeline, compute: { module: m.expose, entryPoint: 'meterSolve' } }),
    computePipeline(device, 'Develop light screen', { label: 'Develop light screen', layout: m.exposeLayout.pipeline, compute: { module: m.expose, entryPoint: 'developScreen' } }),
    renderPipeline(device, 'Read radiance', {
      label: 'Read radiance', layout: m.presentLayout.pipeline,
      vertex: { module: m.present, entryPoint: 'corner' },
      fragment: { module: m.present, entryPoint: 'readPixel', targets: [{ format }] },
      depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'always' },
    }),
    ...m.means.pipes,
  ] as const);
  if (!pipes.ok) return failed(fault(pipes.error.message));
  mark('light programs ready');
  const [
    binClearMeta, binClearSlots, binProject, binCountWide, binAllocTiles,
    binAllocPixels, binScatterDirect, binScatterWide, binAccumSlices, binFinalizePixels,
    reproject, renew, compose, resolve, pullTiles, pullUp, pushDown, newHits,
    meterClear, meterBins, meterSolve, developScreen, present, take, keep, show, carry,
  ] = pipes.value;
  const first = (label: keyof typeof USES, pipeline: GPUComputePipeline): FirstUse => ({ label, pipeline, layout: m[`${label}Layout`].group, uses: USES[label], uniformBytes: UNIFORM_ALIGN_BYTES });
  await useOnce(device, [first('compose', compose), first('resolve', resolve), first('newHits', newHits)]);
  return succeeded(new LightScreen(device, {
    layouts: {
      bin: m.binLayout.group,
      reproject: m.reprojectLayout.group,
      compose: m.composeLayout.group,
      resolve: m.resolveLayout.group,
      newHits: m.newHitsLayout.group,
      expose: m.exposeLayout.group,
      present: m.presentLayout.group,
      measure: m.measureLayout.group,
    },
    galaxies: () => galaxiesOn(device, m.composeLayout),
    measures: () => measuresOn(device, m.measureLayout.pipeline),
    binClearMeta, binClearSlots, binProject, binCountWide, binAllocTiles,
    binAllocPixels, binScatterDirect, binScatterWide, binAccumSlices, binFinalizePixels,
    reproject, renew, compose, resolve, pullTiles, pullUp, pushDown, newHits,
    meterClear, meterBins, meterSolve, developScreen, present,
    means: { layouts: m.means.layouts, take, keep, show, carry },
  }));
}

interface FrameGeometry {
  readonly width: number;
  readonly height: number;
  readonly focalPx: number;
  readonly tilePx: number;
  readonly tilesX: number;
  readonly tilesY: number;
  readonly tileCount: number;
  readonly binLayout: BinLayout;
  readonly binPlan: BinPlan;
}

interface PendingExact {
  readonly geom: FrameGeometry;
  readonly bands: Bands;
  readonly channels: Channels;
  readonly sceneKey: string;
  key: string;
  mode: LightMode;
  gain: number;
  nextTile: number;
  round: number;
  readonly rounds: number;
  dispatches: number;
}

type RayChunk = Pick<ComposeChunk, 'firstTile' | 'tileBatch'> & { readonly stride: number; readonly phase: number; readonly rays: LiveRays };
export interface LightWatch { encode(encoder: GPUCommandEncoder, light: { readonly rays: GPUBuffer; readonly history: GPUBuffer; readonly finished: GPUBuffer; readonly hits?: GPUBuffer; readonly widthPx: number; readonly heightPx: number }): void }
type Told = Pick<SentTiles, 'view' | 'tables' | 'first' | 'rays' | 'count' | 'perTile' | 'fineness' | 'passes' | 'full' | 'why' | 'kind'>;

interface ScheduledFrame {
  readonly geom: FrameGeometry;
  readonly matter: PackedMatter;
  readonly bands: Bands;
  readonly channels: Channels;
  readonly mode: LightMode;
  readonly gain: number;
  readonly key: string;
  readonly sceneKey: string;
  readonly exact: boolean;
  readonly spaces: readonly DrawnBody<GPUComputePipeline>[];
  readonly runBin: boolean;
  readonly runReproject: boolean;
  readonly resetHistory: boolean;
  readonly firstTile: number;
  readonly tileBatch: number;
  readonly renew?: readonly PixelRect[];
  readonly spread?: number;
  readonly area?: TileArea;
  readonly tileAt?: (place: number) => number;
  readonly fills?: number;
  readonly composeChunks?: readonly RayChunk[];
  readonly stride: number;
  readonly phase: number;
  readonly round: number;
  readonly runResolve: boolean;
  readonly finishes: boolean;
  readonly reexposeOnly: boolean;
  readonly prevSnap?: CameraSnap;
  readonly currSnap: CameraSnap;
  readonly frames: FlatFrame['frames'];
  readonly hasGpuSurfaceHits: boolean;
  readonly settledAfter: boolean;
  readonly passes?: boolean;
  readonly behindM?: number;
  readonly outshinesWm2Sr?: number;
  readonly sendings?: readonly { readonly chunks: number; readonly sent: Told }[];
}

const onTiles = ([left, top, right, bottom]: PixelRect, { tilePx, width, height }: Pick<FrameGeometry, 'tilePx' | 'width' | 'height'>): PixelRect =>
  [tilePx * Math.floor(left / tilePx), tilePx * Math.floor(top / tilePx), Math.min(width, tilePx * Math.ceil(right / tilePx)), Math.min(height, tilePx * Math.ceil(bottom / tilePx))];

function chooseLiveStride(tileCount: number, override?: 1 | 2 | 4): 1 | 2 | 4 {
  if (override) return override;
  if (tileCount <= MAX_TILES_PER_SLICE) return 1;
  if (tileCount <= MAX_TILES_PER_SLICE * 4) return 2;
  return 4;
}

// source: ESTIMATE, a list that outgrew its room gets a quarter more, so that a scene that fills up does not make it anew at every body
const GROWN = 1.25;
// source: OURS, a clock is read two or three frames after it is sent
const CLOCKS = 12;
// source: OURS, the reach of the fill where a step narrower than four pixels has not come yet
const LEAST_REACH_PX = 4;
// source: OURS, new matter in a smaller share of the frame does not make the cost of a batch unknown
const COST_SHARE = 0.05;
// source: collect.ts matterSignature, the number of the answer at its end
const CHOICE = /\|H:(.*)$/;
// source: collect.ts matterSignature, the count of the far web and the number of the choice it was drawn in, which ticks with every tile that comes
// source: OURS, room that other tables have given back is looked for now and then while the eye stays in a system
const FINER_ASKED_MS = 5000;
const FAR_WEB = /\|F:[\d+]+|\|W:\d+|(?<=\|H:)\d+/g;

interface CatchUp { readonly id: number; readonly rect: PixelRect; readonly area: TileArea; readonly tiles: number; sweeps?: readonly RaySweep[]; phase: number; cursor: number }
// source: OURS, places under more tiles than this are the picture; new matter in a finished picture is looked at so many times more
const CATCH_SHARE = 0.6, CATCH_ROUNDS = 16;
// source: OURS, what comes within this time comes together; one whole picture passes into the next over a fifth of a second, longer than the eye takes for a cut (Ricco and Bloch, a tenth)
const GATHER_MS = 1000, PASS_MS = 200;
// source: OURS, the longest that a rule may keep the screen as it is: the first picture of a place an eye has come to, and what comes after it. Then the next sweep that is whole is shown, and never one on its way, whose tiles stand as squares beside the old ones
const FIRST_HELD_MS = 1000, HELD_MS = 5000;
// source: OURS, whatever a picture still waits for, matter that has stood so long at its door comes in
const LET_IN_MS = 4000;
// source: OURS, the next visit begins in the same frame when it finds room for a fourth of what the frame has already
const RUN_SHARE = 4;

export class LightScreen {
  private readonly batch: TileBatch;
  private readonly lists?: TileLists;
  private readonly clocks: FlatTime[];
  private timing: { readonly clock: FlatTime; readonly sent: Told; readonly runs: number }[] = [];
  // source: OURS, many devices have no clocks; there a batch is a submission of its own and is timed by the wall
  private readonly wall?: WallTime;
  private walled: { readonly sent: Told; readonly from: Mark; readonly to: Mark }[] = [];
  private beganMs = 0;
  private readonly filling = new FrameFill();
  private readonly collector = new Collector();
  private arenas: PackArenas & { readonly points: PointPlaces } = { ...createPackArenas(), points: new PointPlaces(PRIMITIVE_ROWS) };
  private readonly tables = [this.arenas, createPackArenas()] as const;
  private table = 0;
  private staging?: { readonly matter: PackedMatter; readonly scene: LightScene; readonly key: string; readonly spaces: FlatScene['spaces'] };
  private packing = { gatherMs: 0, packMs: 0 };
  private readonly sheets: NebulaMaps;
  private readonly measures: VolumeMeasures;
  private readonly fills: VolumeFills;
  readonly sky: SkyKeeper;
  private skyFrame?: SkyFrame;
  private skyShown = false;
  private skyWay: SkyWay = 'live';
  private finerAskedMs = -Infinity;
  private readonly passage = new SkyPassage();
  private readonly leaps = new EyeLeaps();
  // source: OURS, a sky that has become finer asks for the rays of the whole frame again and throws no shown light away
  private skySeen = '';
  // source: OURS, the matter whose every pixel has had its first ray: a sky that grows finer or an eye that turns does not take the chip back from the tiles, a world that changes does
  private skyAfter?: string;
  private readonly means: PixelMeans;
  private wakeNow = () => {};
  private takenMs = 0;
  private beforeBuf?: GPUBuffer;
  private newHitsGroup?: GPUBindGroup;
  private hitsNew = false;
  private lookNew = false;
  private looksOld = false;
  private cutShort = false;
  private owedFromMs?: number;
  private historyEye = '';
  private hitsEye = '';
  private passedUniform?: GPUBuffer;
  private passFromMs = -Infinity;

  private binUniform?: GPUBuffer;
  private reprojectUniform?: GPUBuffer;
  private composeUniform?: GPUBuffer;
  private resolveUniform?: GPUBuffer;
  private exposeUniform?: GPUBuffer;

  private viewsBuf?: GPUBuffer;
  private readonly buffers: MatterBuffers;
  private readonly bins: RebuiltBuffers;
  private projBuf?: GPUBuffer;
  private tileMetaBuf?: GPUBuffer;
  private tileDataBuf?: GPUBuffer;
  private ptAccumBuf?: GPUBuffer;
  private spacesBuf?: GPUBuffer;
  private surfaceHitsBuf?: GPUBuffer;
  private sparseBuf?: GPUBuffer;
  private historyBuf?: GPUBuffer;
  private radianceBuf?: GPUBuffer;
  private meterBuf?: GPUBuffer;
  private readbackBuf?: GPUBuffer;
  private screenBuf?: GPUBuffer;

  private binGroup?: GPUBindGroup;
  private composeGroup?: GPUBindGroup;
  private reprojectGroup?: GPUBindGroup;
  private resolveGroup?: GPUBindGroup;
  private exposeGroup?: GPUBindGroup;
  private presentedBuf?: GPUBuffer;
  private presentGroup?: GPUBindGroup;
  private readonly bodies = new BodyPrograms<GPUComputePipeline>(parts => this.bodyProgram(parts));
  private held: readonly (Body & { readonly id: string })[] = [];
  private offered: readonly GpuVolumeShaderPart[] = [];
  private drawn: readonly DrawnBody<GPUComputePipeline>[] = [];

  private uniformScratch = new Uint32Array(UNIFORM_ALIGN_BYTES / 4);

  private uploadedMatterKey = '';
  private readonly matterViews = new MatterViews();
  private uploadedMatter?: PackedMatter;
  private uploadedBands?: Bands;
  private uploadedChannels?: Channels;

  private exactMode = false;
  liveStride?: 1 | 2 | 4;

  private hasHistory = false;
  private lastSnap?: CameraSnap;
  private framesOfLight?: FlightFrames;
  private liveSceneKey = '';
  private standing?: string;
  private askedBands?: { readonly revision: number; readonly key: string };
  private nearMatter?: string;
  private coverFromMs = 0;
  private owed = false;
  private liveSweeps: readonly RaySweep[] = [{ stride: 1, rays: 'next', share: 1 }];
  private readonly eyeJumps = new EyeJumps();
  watch?: LightWatch;
  get changes(): readonly Change[] { return this.renewed.recent(); }
  private readonly renewed = new RenewedPlaces(DEEP);
  private packed?: LightScene;
  private costly = '';
  private cost = '';
  private costView = 0;
  private costs = 0;
  private liveBlank = false;
  private keepsWhole = false;
  private seenBy?: string;
  private livePhase = 0;
  private liveTileCursor = 0;
  private liveSweepStart = 0;
  private liveRound = 0;
  private rounds = 0;
  private catching: readonly CatchUp[] = [];
  private catches = 0;
  private sweptOnce = false;
  private liveSettled = false;
  private viewed = '';
  private stood = { key: '', atMs: 0, rayMs: 0 };
  private liveFrameIndex = 0;

  private pendingExact?: PendingExact;
  private scheduled?: ScheduledFrame;
  private completedExact?: { geom: FrameGeometry; matter: PackedMatter; bands: Bands; channels: Channels; sceneKey: string };

  private shownKey?: string;
  private shownWidth = 0;
  private shownHeight = 0;
  private shownReady = false;
  private gpuSurfaceHitsWritten = false;
  private hitsOf = 0;
  private tablesSent = 0;
  private volumeWrites = 0;
  private viewsWhole = true;
  private unsoundThings: readonly string[] = [];
  private readonly asked = new BatchLog();
  private outOfStep = false;
  private lastEye = '';
  private standsStill = false;
  private roundsToFill = 0;
  private shownMs = -Infinity;
  private unsettledMs = -Infinity;
  private shownScene = '';
  private lastSeen?: Readonly<Record<Exclude<Restart, 'rest'>, string>>;
  private raysHeld = 0;
  private coverAgain = false;
  private pagesRenew = false;
  private frameTurn = false;
  private mapping = false;
  private copiedStats = false;
  private binned?: BinLayout;
  private binnedWide = 1;
  lost: LightLost = { entries: 0, points: 0, cutRays: 0, fullRays: 0 };
  private destroyed = false;
  private chain?: { run(scene: GpuRadianceTarget, step: GpuCameraStep): Answer<GpuScreenTarget>; takes(scene: GpuRadianceTarget): boolean; holds(scene: GpuRadianceTarget, step: GpuCameraStep): boolean; readonly waiting: boolean; readonly turn: number };

  readonly stats = {
    lightPixels: 0,
    lightEntries: 0,
    lightEntriesLost: 0,
    lightPointsLost: 0,
    lightRaysCut: 0,
    lightRaysByMean: 0,
    lightRaysFull: 0,
    lightRaysUnsound: 0,
    lightRenewals: 0,
    lightRaysThrown: 0,
    lightThrownMs: 0,
    raySamples: 0,
    maxRaySamples: 0,
    referenceWm2Sr: 0,
    lightTiles: 0,
    lightPasses: 0,
    lightBinDispatches: 0,
    lightComposeDispatches: 0,
    lightMaxPtSlots: 0,
    lightStride: 1,
    lightExact: 0,
    lightSkyTiles: 0,
    lightSkySeen: 0,
    lightSkyMissing: 0,
    lightSkyShown: 0,
    lightSkyRays: 0,
    lightSkyCoveredMs: 0,
    lightSkyFinestMs: 0,
    lightSkyLongestMs: 0,
    lightSkyChipBytes: 0,
    lightSkyPageBytes: 0,
    lightSettled: 0,
    lightRounds: 0,
    lightRestarts: 0,
    lightRestartsByEye: 0, lightRestartsByProgram: 0, lightRestartsByMatter: 0, lightRestartsByGround: 0, lightRestartsByChoice: 0, lightRestartsByRest: 0, lightRestartsTorn: 0, lightRestartsStood: 0, lightStoodMs: 0, lightStoodRayMs: 0, lightStoodFrames: 0, lightStoodFreeMs: 0, lightEyeStep: 0,
    lightLooks: 0,
    lightLooksOwed: 0,
    lightSweepsSent: 0,
    lightRaysSent: 0,
    lightRayMs: 0,
    lightByWall: 0,
    lightFramesWaited: 0,
    lightOwedMs: 0,
    lightBatchRays: 0,
    lightBatchWaitMs: 0,
    lightBatchHeldMs: 0,
    lightCoverMs: 0,
    lightOpenRays: 0,
    lightOpenSteps: 0,
    lightSolidRays: 0,
    lightSolidSteps: 0,
    lightStepsBehind: 0,
    lightBoundedRays: 0, lightLeftAtMostWm2: 0,
    lightShownMixed: 0,
    lightLongestMs: 0,
    lightEveryPixelMs: 0,
    lightEveryPixelRayMs: 0,
    lightSettledMs: 0,
    lightPageMs: 0,
    lightGatherMs: 0,
    lightPackMs: 0,
    lightUploadMs: 0,
    lightMatterUploadedBytes: 0,
    lightPrimitiveCount: 0,
  };

  constructor(
    private readonly device: GPUDevice,
    private readonly pipes: ScreenPipelines,
  ) {
    this.arenas.volumes.staged = true;
    this.buffers = new MatterBuffers(device);
    this.bins = new RebuiltBuffers(device);
    const stamped = device.features?.has('timestamp-query') ?? false, byWall = !stamped && makesOnChip(device.adapterInfo);
    this.batch = new TileBatch(stamped || byWall, drawsByProcessor(device.adapterInfo), byWall);
    if (byWall) this.wall = new WallTime(device.queue);
    this.stats.lightByWall = Number(byWall);
    if (stamped || byWall) this.lists = new TileLists(device, () => this.wakeNow());
    this.clocks = Array.from({ length: stamped ? CLOCKS : 0 }, () => new FlatTime(device, {}));
    this.means = new PixelMeans(device, pipes.means);
    this.sheets = new NebulaMaps(device, () => this.wakeNow());
    this.collector.sheets = this.sheets;
    this.fills = new VolumeFills(device, FILLS, () => this.wakeNow());
    this.collector.skySlots = skySlots(Math.min(device.limits.maxBufferSize, device.limits.maxStorageBufferBindingSize));
    this.sky = new SkyKeeper(device, pipes.layouts.compose, () => this.wakeNow(), this.collector.skySlots);
    this.measures = new VolumeMeasures(device, pipes.layouts.measure, MEASURES, () => this.wakeNow());
    heard(pipes.galaxies().then(pipeline => {
      if (this.destroyed) return;
      this.galaxies = pipeline ?? 'refused';
      this.anew();
      this.wakeNow();
    }), 'Could not make the light program of the galaxies');
    heard(pipes.measures().then(made => { this.measures.opened(made ?? 'refused'); }), 'Could not make the programs that measure the galaxies');
  }

  private galaxies?: GPUComputePipeline | 'refused';
  private get deep(): GPUComputePipeline | undefined { return this.galaxies === 'refused' ? undefined : this.galaxies; }
  private anew(): void {
    this.liveSceneKey = '';
    this.pendingExact = this.completedExact = undefined;
    this.shownKey = undefined;
  }

  set marched(on: boolean) { this.collector.marched = on; }
  set skyWork(work: MatterBuffers['skyWork']) { this.buffers.skyWork = work; }
  get exact(): boolean { return this.exactMode; }
  set exact(on: boolean) {
    if (this.exactMode === on) return;
    this.exactMode = on;
    this.pendingExact = undefined;
    this.completedExact = undefined;
    this.liveSceneKey = '';
    this.liveSettled = false;
    this.shownKey = undefined;
  }

  private get timesRays(): boolean { return this.clocks.length > 0 || !!this.wall; }
  get ready() { return this.shownReady && !!this.presentGroup; }
  get making() { return this.sheets.waiting > 0; }
  private get passed(): number { return Math.min(1, (profileMs() - this.passFromMs) / PASS_MS); }
  private storeClock?: FlatFrame['passing'];
  private stoodMs?: number;
  get waiting() {
    if (this.staging || this.storeClock && (this.buffers.due(this.storeClock.nowS) || this.bins.due(this.storeClock.nowS))) return true;
    if (this.passed < 1 || this.scheduled || this.making || this.chain?.waiting) return true;
    if (this.exactMode) return !!this.pendingExact || this.shownReady && this.owesLook;
    return this.shownReady && (!this.liveSettled || this.owed || this.owesLook);
  }

  // source: OURS, the picture on the screen is of matter or ground that has changed since
  get showsOlder(): boolean { return !this.exactMode && this.shownReady && (this.owed || this.shownScene !== this.liveSceneKey); }

  private get lightNow() { return { round: this.liveRound, settled: this.exactMode ? !this.pendingExact : this.liveSettled }; }
  private get owesLook(): boolean { return this.gpuSurfaceHitsWritten && this.means.owes(this.lightNow); }
  private get dueLook(): boolean { return this.gpuSurfaceHitsWritten && this.means.asks(this.lightNow); }
  private get keepsEye(): boolean { return this.hasHistory && this.shownReady && !!this.beforeBuf && this.historyEye === this.hitsEye; }
  get asksLook(): boolean { return !!this.scheduled && (this.scheduled.runResolve || this.keepsEye && !this.scheduled.reexposeOnly) && this.dueLook; }
  endLook(): void { this.means.ended(); }
  nextLook(): number { return this.means.looks.next(); }

  get bytes() {
    let total = 0;
    for (const buf of [
      this.binUniform, this.reprojectUniform, this.composeUniform, this.resolveUniform, this.exposeUniform,
      this.viewsBuf, this.projBuf, this.tileMetaBuf, this.tileDataBuf, this.ptAccumBuf,
      this.spacesBuf, this.surfaceHitsBuf,
      this.sparseBuf, this.historyBuf, this.radianceBuf, this.meterBuf, this.readbackBuf, this.screenBuf, this.beforeBuf,
    ]) {
      total += buf?.size ?? 0;
    }
    return total + this.means.bytes + this.buffers.bytes;
  }

  setCameraChain<Optical, Signal, Developed>(chain?: GpuCameraChain<Optical, Signal, Developed>): void {
    this.chain = chain && { takes: scene => chain.takes?.(scene) ?? true, holds: (scene, step) => !!chain.holds?.(scene, step), get waiting() { return !!chain.waiting; }, get turn() { return chain.turn ?? 0; }, run: (scene, step) => {
      const optical = chain.optics(scene, step);
      if (!optical.ok) return optical;
      const signal = chain.sensor(optical.value, step);
      if (!signal.ok) return signal;
      const developed = chain.film(signal.value, step);
      if (!developed.ok) return developed;
      return chain.look(developed.value, step);
    } };
    this.shownKey = undefined;
  }

  private get galaxiesLate(): readonly string[] {
    const { missing } = this.measures;
    if (this.deep && !missing) return [];
    const says = this.deep ? 'drawn with the escape of their light unmeasured, ' + missing : this.galaxies ? 'the device refused their program' : 'their program is being made';
    return (this.packed?.customVolumes ?? []).flatMap(({ hookId, address }) => DEEP.has(hookId) ? [`${address}: galaxies: ${says}`] : []);
  }

  // source: OURS, matter that is in the scene and not in the picture, for its program is not made yet or was refused
  get undrawn(): readonly string[] {
    const { late, lights } = this.collector, laid = new Set(this.packed?.customVolumes.map(({ hookId, address }) => hookId + '|' + address));
    const unlaid = lights.filter(({ hookId, address }) => !laid.has(hookId + '|' + address) && !late.some(body => body.address === address));
    return [...late.map(({ address, what }) => `${address}: ${what}`), ...unlaid.map(({ hookId, address }) => `${address}: ${this.offered.find(part => part.hookId === hookId)?.id ?? 'light'}: not laid in the picture yet`), ...this.bodies.late(this.held), ...this.galaxiesLate];
  }

  private async bodyProgram(parts: readonly GpuVolumeShaderPart[]): Promise<GPUComputePipeline | undefined> {
    const named = parts.map(({ id }) => id).join(' + ');
    mark('program asked: ' + named);
    const label = 'Compose body space';
    const layout = this.device.createPipelineLayout({ label, bindGroupLayouts: [this.pipes.layouts.compose] });
    const module = this.device.createShaderModule({ label, code: composeCode(parts, 'body') });
    const built = await computePipeline(this.device, label, { label, layout, compute: { module, entryPoint: 'composeTile' } }, true);
    if (!built.ok) return undefined;
    await useOnce(this.device, [{ label, pipeline: built.value, layout: this.pipes.layouts.compose, uses: USES.compose, uniformBytes: UNIFORM_ALIGN_BYTES }]);
    mark('program ready: ' + named);
    return built.value;
  }

  // source: OURS, a picture in the making ends with the programs it began with
  syncBodies(offered: readonly GpuVolumeShaderPart[], held: readonly { readonly hookId: number; readonly frame: number }[], expected: readonly (readonly GpuVolumeShaderPart[])[], wake: () => void, spaces: FlatScene['spaces'] = [], ahead: readonly (readonly GpuVolumeShaderPart[])[] = []): void {
    this.offered = offered;
    this.held = bodiesHeld(offered, held).map(body => ({ ...body, id: spaces[body.frame]?.frame.id ?? '' }));
    this.drawn = this.bodies.drawn(this.held);
    this.bodies.ask([...this.held.map(({ parts }) => parts), ...expected], () => {
      if (this.destroyed) return;
      const before = this.drawn;
      this.drawn = this.bodies.drawn(this.held);
      if (this.drawn.length !== before.length || this.drawn.some(({ program }, i) => program !== before[i]!.program)) this.anew();
      wake();
    }, ahead);
  }

  private rim?: RimPlace;
  private rimPlaced(spaces: FlatScene['spaces'], { rows: { floats, stride } }: FlatView, focalPx: number): RimPlace | undefined {
    let widest: RimPlace | undefined;
    spaces.forEach((space, i) => {
      for (const { radiusM, outerKm } of (space as Partial<AirSpace>).airColumns ?? []) {
        const at = i * stride, metres = floats[at + 15]!, eye = [0, 1, 2].map(k => floats[at + k]! + floats[at + 4 + k]! + floats[at + 19]! * floats[at + 16 + k]!);
        const along = (row: number) => [0, 1, 2].reduce((sum, k) => sum - floats[at + row + k]! * eye[k]! * metres, 0);
        const rim = rimOf([along(8), along(12), -along(16)], radiusM, 1000 * outerKm, focalPx);
        if (rim && rim.groundPx > (widest?.groundPx ?? 0)) widest = rim;
      }
    });
    return widest;
  }

  private sea?: PlainSeaPlace;
  private seaPlaced(views: Float32Array, stride: number): PlainSeaPlace | undefined {
    const water = this.packed?.customVolumes.find(({ blocks }) => blocks?.some(({ key }) => key === CORNERS_KEY));
    if (!water?.params) return undefined;
    const row = (at: number) => [...views.subarray(water.frame! * stride + at, water.frame! * stride + at + 3)];
    return { corners: this.arenas.volumes.standing(CORNERS_KEY), right: row(8), down: row(12), back: row(16), wm2PerNmgy: water.params.slice(0, 3) };
  }

  get batchesTold() { return this.batch.told20; }

  get tablesHeld(): readonly { readonly key: string; readonly megabytes: number }[] {
    const { volumes } = this.arenas, megabytes = (vec4s: number) => Math.round(vec4s / 6553.6) / 10;
    return [{ key: 'all of the volumes', megabytes: megabytes(volumes.vec4s) }, { key: 'all of the skies', megabytes: megabytes(volumes.sky.vec4s) }, ...volumes.biggest(12).map(({ key, vec4s }) => ({ key, megabytes: megabytes(vec4s) }))];
  }

  get volumeRows(): SurfaceHitEncodeStep['volumes'] {
    const { volumes: buffer } = this.buffers;
    return buffer && this.uploadedMatter && { buffer, first: key => this.arenas.volumes.standing(key) };
  }

  // source: OURS, where a page of ground brings water with it, the frame is asked for anew at each: a standing eye whose picture is not whole yet asks for no more pages for so long. Bodies alone hold nothing up, for each answer brings the wishes for the next pieces
  get gathers(): boolean { return this.standsStill && this.pagesRenew && !!this.liveSceneKey && !this.covered && profileMs() - this.takenMs < GATHER_MS; }

  private get mainCovered(): boolean { return this.liveRound > 0 || this.livePhase >= coverSweeps(this.liveSweeps); }

  private place(rect: PixelRect, { tilePx }: FrameGeometry, sweeps?: readonly RaySweep[]): CatchUp {
    const area = tilesUnder([rect], tilePx);
    return { id: ++this.catches, rect, area, tiles: area.wide * area.high, sweeps, phase: 0, cursor: 0 };
  }

  private coversOf(sweeps: readonly RaySweep[]): readonly RaySweep[] { return sweeps.slice(0, coverSweeps(sweeps)); }

  private get covered(): boolean {
    return this.liveSettled || this.mainCovered && this.catching.every(({ sweeps, phase }) => !!sweeps && phase >= coverSweeps(sweeps));
  }

  get hits(): GPUBuffer | undefined { return this.surfaceHitsBuf; }
  get drawnScene(): LightScene | undefined { return this.packed; }
  get surfacesKey(): string { return [this.standing, this.nearMatter, this.tablesSent].join('/'); }

  lightAt(x: number, y: number) {
    const { surfaceHitsBuf: hits, radianceBuf: light, shownWidth, shownHeight } = this;
    if (!hits || !light || x >= shownWidth || y >= shownHeight) return undefined;
    return readPixelLight(this.device, hits, light, y * shownWidth + x, this.gpuSurfaceHitsWritten || !!this.uploadedMatter?.hasSurfaceHits);
  }

  captured(): { readonly passes: readonly CapturedPass[]; readonly buffers: ReadonlyMap<string, GPUBuffer> } | undefined {
    const { prims, volumes } = this.buffers, buffers = new Map<string, GPUBuffer>();
    const held = { composeUniform: this.composeUniform, views: this.viewsBuf, tiles: this.tileDataBuf, prims, spaces: this.spacesBuf, hits: this.surfaceHitsBuf, rays: this.sparseBuf, volumes,
      exposeUniform: this.exposeUniform, light: this.radianceBuf, meter: this.meterBuf, screen: this.screenBuf };
    for (const [name, buffer] of Object.entries(held)) if (buffer) buffers.set(name, buffer);
    if (buffers.size !== Object.keys(held).length || !this.shownWidth) return;
    const compose = ['composeUniform', 'views', 'tiles', 'prims', 'spaces', 'hits', 'rays', 'volumes'] as const;
    return { buffers, passes: [
      ...[...new Set(this.drawn.map(({ program }) => program))].map(({ parts }, i) => ({ name: 'body' + (i ? ' ' + (i + 1) : ''), entry: 'composeTile', code: composeCode(parts, 'body'), bindings: compose })),
      { name: 'light', entry: 'composeTile', code: composeCode(this.deep ? OWN_PARTS : [], 'deep'), bindings: compose },
      { name: 'expose', entry: 'developScreen', code: exposeCode(), bindings: ['exposeUniform', 'light', 'meter', 'screen'] },
    ] };
  }

  async scan() {
    const { surfaceHitsBuf: hits, radianceBuf: light, shownWidth, shownHeight } = this;
    if (!hits || !light || !shownWidth) return undefined;
    const { scanLight } = await import('./scan/index.gpu');
    return scanLight(this.device, hits, light, shownWidth, shownHeight, this.gpuSurfaceHitsWritten || !!this.uploadedMatter?.hasSurfaceHits, this.packed?.brightestWm2Sr);
  }

  watching?: Pick<ShownWatch, 'encode'>;
  watchShown(encoder: GPUCommandEncoder): void {
    const { presentedBuf: screen, beforeBuf: before, radianceBuf: light, lastSnap: eye, shownWidth: widthPx, shownHeight: heightPx } = this;
    if (this.ready && screen && before && light && eye && this.framesOfLight) this.watching!.encode(encoder, { screen, before, light, widthPx, heightPx, passed: this.passed, eye, frames: this.framesOfLight });
  }

  // source: waters/column.wgsl waterSpan, a hit names its triangle in the table of the water, and the light of a bed is that under the water of its own page: while a table is on its way the hits of the one that stands stay, or a bed is lit through the water of another depth
  get takesHits(): boolean { return !this.standsStill || !this.gpuSurfaceHitsWritten || !this.staging; }

  get tableComes(): boolean { return this.standsStill && !!this.staging; }

  // source: OURS, a table of far lights that comes lays the same solids again; through the same place of the pixels they are the same hits, and the looks since then stay
  private solids?: { readonly standing?: string; readonly turn: number };
  private hitsMoment?: Moment;
  private carriedMoment?: Moment;

  beginSurfaceHits(width: number, height: number, stood = false, moment?: Moment): Result<GpuSurfaceHitTarget, ScreenFault> {
    const same = stood && !!this.solids && this.solids.standing === this.standing;
    const solids = same ? this.solids! : { standing: this.standing, turn: this.nextLook() };
    let written = false;
    const storage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    const byteLength = Math.max(80, width * height * SURFACE_HIT_FLOATS * 4);
    return attempt(() => {
      const sh = this.ensureBuffer(this.surfaceHitsBuf, byteLength, storage | GPUBufferUsage.COPY_SRC, 'Picture surface hits');
      this.surfaceHitsBuf = sh.buffer;
      if (sh.changed) {
        this.composeGroup = undefined;
        this.reprojectGroup = undefined;
        this.resolveGroup = undefined;
      }
      if (this.uploadedMatter?.hasSurfaceHits) this.device.queue.writeBuffer(sh.buffer, 0, this.uploadedMatter.surfaceHits);
      return {
        width,
        height,
        strideFloats: SURFACE_HIT_FLOATS,
        buffer: sh.buffer,
        hasPriorHits: this.uploadedMatter?.hasSurfaceHits === true,
        markWritten: () => { written = true; },
        take: () => {
          this.solids = solids;
          this.gpuSurfaceHitsWritten = written;
          this.hitsMoment = written ? moment : undefined;
          this.hitsNew = true;
          if (!written) return;
          this.hitsOf = this.tablesSent;
          if (!same) this.means.lay('first');
        },
        turn: solids.turn,
      } as GpuSurfaceHitTarget;
    }, fault);
  }

  private presents(shown: GPUBuffer): GPUBindGroup {
    const { STORAGE, UNIFORM, COPY_DST } = GPUBufferUsage;
    if (this.beforeBuf?.size !== shown.size) {
      // source: WebGPU, GPUQueue.submit, work that names a destroyed buffer is refused whole, and the picture before may be copied into this one in the same frame
      retire(this.device, this.beforeBuf);
      this.beforeBuf = this.device.createBuffer({ label: 'Light screen before', size: shown.size, usage: STORAGE | COPY_DST });
      this.newHitsGroup = undefined;
      this.passFromMs = -Infinity;
    }
    this.passedUniform ??= this.device.createBuffer({ label: 'Light screen passes', size: 16, usage: UNIFORM | COPY_DST });
    return groupOf(this.device, this.pipes.layouts.present, [shown, this.beforeBuf, this.passedUniform]);
  }

  beginLook(width: number, height: number): Result<GpuSurfaceHitTarget, ScreenFault> {
    let written = false;
    return attempt(() => {
      return { width, height, strideFloats: SURFACE_HIT_FLOATS, buffer: this.means.lookBuffer(width, height), hasPriorHits: false, kind: 'look', markWritten: () => { written = true; }, take: () => { this.lookNew = true; if (written) this.means.lay('again'); } } as GpuSurfaceHitTarget;
    }, fault);
  }

  private ensureBuffer(current: GPUBuffer | undefined, size: number, usage: GPUBufferUsageFlags, label: string): { buffer: GPUBuffer; changed: boolean } {
    const aligned = Math.max(16, Math.ceil(size / 16) * 16);
    if (current && current.size >= aligned) return { buffer: current, changed: false };
    const { maxStorageBufferBindingSize: most, maxBufferSize } = this.device.limits;
    const roomy = current ? Math.max(aligned, Math.min(16 * Math.ceil(GROWN * aligned / 16), most, maxBufferSize)) : aligned;
    current?.destroy();
    return { buffer: this.device.createBuffer({ label, size: roomy, usage }), changed: true };
  }

  private readonly uniformWords = new ArrayBuffer(COMPOSE_UNIFORM_BYTES);

  private scratchFor(slots: number): Uint32Array<ArrayBuffer> {
    const wordsNeeded = Math.max(1, slots) * (UNIFORM_ALIGN_BYTES / 4);
    if (this.uniformScratch.length < wordsNeeded) {
      this.uniformScratch = new Uint32Array(wordsNeeded);
    }
    return this.uniformScratch.subarray(0, wordsNeeded);
  }

  private stageMatter(frame: FlatFrame, hosts: Hosts<FlatFrame>, asked: string, limit: number, whole: boolean): Result<boolean, ScreenFault> {
    this.storeClock = frame.passing;
    this.stoodMs = frame.copies?.stoodMs;
    const nowS = frame.passing?.nowS;
    if (!this.staging) {
      if (asked === this.uploadedMatterKey && this.uploadedMatter && (nowS === undefined || !this.buffers.due(nowS))) return succeeded(false);
      const gathered = profileMs(), collected = this.collector.collectMatter(frame, hosts, limit);
      if (!collected.ok) return failed(fault(JSON.stringify(collected.error)));
      const skies = attempt(() => this.buffers.chooseSkies(this.arenas.volumes, collected.value.customVolumes), fault);
      if (!skies.ok) return skies;
      const began = profileMs(), lacks = () => collected.value.customVolumes.map(({ blocks = [], kept = [], beside }) => this.arenas.volumes.lacks([...blocks, ...kept, ...beside ? [beside] : []])).some(Boolean);
      if (lacks()) return succeeded(false);
      const { prims, primIndex, surfaceHits } = this.tables[this.table = 1 - this.table]!;
      this.arenas = { ...this.arenas, prims, primIndex, surfaceHits };
      let packed = packLightMatter(collected.value, limit, this.arenas);
      const { points, volumes } = this.arenas;
      const skyLimit = Math.min(limit, this.buffers.skyLimitBytes);
      const exceeds = () => 16 * volumes.vec4s > limit || 16 * volumes.sky.vec4s > skyLimit;
      if (packed.ok && exceeds()) {
        if (16 * volumes.vec4s > limit) volumes.clear(); else volumes.sky.clear();
        if (lacks()) return succeeded(false);
        packed = packLightMatter(collected.value, limit, this.arenas);
      }
      this.packing = { gatherMs: began - gathered, packMs: profileMs() - began };
      if (!packed.ok) return failed(fault(packed.error.kind === 'outside-law' ? packed.error.says : JSON.stringify(packed.error)));
      if (exceeds()) {
        const sky = 16 * volumes.sky.vec4s > skyLimit;
        const bytes = 16 * (sky ? volumes.sky : volumes).vec4s;
        const biggest = volumes.biggest(6).map(({ key, vec4s }) => `${key} ${(vec4s / 65_536).toFixed(1)} MB`).join(', ');
        return failed(fault(`The ${sky ? 'skies' : 'volumes'} of the picture need ${Math.ceil(bytes / 2 ** 20)} MiB and can use ${Math.floor((sky ? skyLimit : limit) / 2 ** 20)} MiB at once. The biggest: ${biggest}`));
      }
      const { value: matter } = packed, begun = attempt(() => { this.buffers.begin(points, volumes, matter.primIndex, limit, nowS); }, fault);
      if (!begun.ok) return begun;
      this.staging = { matter, scene: collected.value, key: asked, spaces: [...frame.scene.spaces] };
    }
    const { staging, buffers, arenas: { points, volumes } } = this;
    const sent = attempt(() => {
      const all = buffers.send(points, volumes, staging.matter.primIndex, whole ? Infinity : lateRoomBytes(frame.copies?.stoodMs, frame.copies?.mostBytes), frame.copies);
      if (all) buffers.settle(points, volumes, nowS);
      return all;
    }, fault);
    if (!sent.ok || !sent.value) return sent;
    this.fills.moved(buffers.volumesAnew ? undefined : buffers.volumes);
    this.binGroup = this.composeGroup = this.resolveGroup = this.newHitsGroup = undefined;
    this.staging = undefined;
    this.uploadedMatter = staging.matter;
    this.packed = staging.scene;
    this.unsoundThings = unsoundOf(staging.scene);
    this.uploadedBands = staging.scene.bands;
    this.uploadedChannels = staging.scene.channels;
    this.uploadedMatterKey = staging.key;
    this.owedFromMs = undefined;
    this.tablesSent++;
    this.matterViews.pack(staging);
    hosts.lightStands();
    return succeeded(true);
  }

  private ensureFrameBuffers(
    geom: FrameGeometry,
    viewsBytes: number,
    matter: PackedMatter,
    uploadMatter: boolean,
    uploadViews: Float32Array<ArrayBuffer>,
    hasGpuSurfaceHits: boolean,
    composeChunks: readonly Pick<ComposeChunk, 'firstTile' | 'tileBatch'>[],
    stride: number,
    spaceRuns: number,
    rowChunks: number,
  ): Result<number, ScreenFault> {
    const storage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    const uniform = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    const { binLayout, binPlan } = geom;
    const pixels = binLayout.pixelCount;
    const { volumes } = this.arenas;
    const projBytes = binLayout.projFloats * 4;
    const tileMetaBytes = 4 * (binLayout.metaWords + TAIL_WORDS + pullWords(geom.width, geom.height));
    const tileDataBytes = binLayout.tileDataWords * 4;
    const ptAccumBytes = binLayout.ptAccumWords * 4;
    const radBytes = pixels * RADIANCE_PIXEL_BYTES;
    const surfBytes = Math.max(matter.surfaceHits.byteLength, hasGpuSurfaceHits ? pixels * SURFACE_HIT_FLOATS * 4 : 80);

    return attempt(() => {
      let binDirty = false;
      let composeDirty = false;
      let reprojDirty = false;
      let resolveDirty = false;
      let exposeDirty = false;
      let presentDirty = false;

      const binUniformBytes = Math.max(1, binPlan.totalDispatches) * UNIFORM_ALIGN_BYTES;
      const rowUniformBytes = Math.max(1, rowChunks) * UNIFORM_ALIGN_BYTES;
      const compUniformBytes = Math.max(1, composeChunks.length * (1 + spaceRuns)) * UNIFORM_ALIGN_BYTES;

      const bu = this.ensureBuffer(this.binUniform, binUniformBytes, uniform, 'Bin uniform');
      this.binUniform = bu.buffer; binDirty ||= bu.changed;
      const ru = this.ensureBuffer(this.reprojectUniform, rowUniformBytes, uniform, 'Reproject uniform');
      this.reprojectUniform = ru.buffer; reprojDirty ||= ru.changed;
      const cu = this.ensureBuffer(this.composeUniform, compUniformBytes, uniform, 'Compose uniform');
      this.composeUniform = cu.buffer; composeDirty ||= cu.changed;
      const rsu = this.ensureBuffer(this.resolveUniform, rowUniformBytes + (PULL_LEVELS + pullPieces(geom.width, geom.height).length) * UNIFORM_ALIGN_BYTES, uniform, 'Resolve uniform');
      this.resolveUniform = rsu.buffer; resolveDirty ||= rsu.changed;
      const eu = this.ensureBuffer(this.exposeUniform, rowUniformBytes, uniform, 'Expose uniform');
      this.exposeUniform = eu.buffer; exposeDirty ||= eu.changed;

      const vw = this.ensureBuffer(this.viewsBuf, Math.max(96, viewsBytes), storage, 'Picture views');
      this.viewsBuf = vw.buffer; binDirty ||= vw.changed; composeDirty ||= vw.changed;
      const pj = this.bins.ensure(this.projBuf, projBytes, storage, 'Picture projected primitives');
      this.projBuf = pj.buffer; binDirty ||= pj.changed;
      const tm = this.bins.ensure(this.tileMetaBuf, tileMetaBytes, storage | GPUBufferUsage.COPY_SRC, 'Picture tile counters');
      this.tileMetaBuf = tm.buffer; binDirty ||= tm.changed; resolveDirty ||= tm.changed;
      const td = this.bins.ensure(this.tileDataBuf, tileDataBytes, storage | GPUBufferUsage.COPY_SRC, 'Picture tiles');
      this.tileDataBuf = td.buffer; binDirty ||= td.changed; composeDirty ||= td.changed; resolveDirty ||= td.changed;
      const pa = this.bins.ensure(this.ptAccumBuf, ptAccumBytes, storage, 'Picture point accumulators');
      this.ptAccumBuf = pa.buffer; binDirty ||= pa.changed;
      const bodies = this.bins.ensure(this.spacesBuf, Math.max(SPACE_PIXEL_BYTES, spaceBytes(composeChunks, geom.tilePx, stride, spaceRuns)), storage, 'Picture body spaces');
      this.spacesBuf = bodies.buffer; composeDirty ||= bodies.changed;
      const sh = this.ensureBuffer(this.surfaceHitsBuf, surfBytes, storage | GPUBufferUsage.COPY_SRC, 'Picture surface hits');
      this.surfaceHitsBuf = sh.buffer; composeDirty ||= sh.changed; reprojDirty ||= sh.changed; resolveDirty ||= sh.changed;

      const sp = this.ensureBuffer(this.sparseBuf, radBytes, storage, 'Sparse spectral radiance');
      this.sparseBuf = sp.buffer; composeDirty ||= sp.changed; reprojDirty ||= sp.changed; resolveDirty ||= sp.changed;
      const history = this.ensureBuffer(this.historyBuf, pixels * HISTORY_PIXEL_BYTES, storage, 'Light history');
      this.historyBuf = history.buffer; reprojDirty ||= history.changed; resolveDirty ||= history.changed;
      const resolved = this.ensureBuffer(this.radianceBuf, radBytes, storage | GPUBufferUsage.COPY_SRC, 'Resolved light');
      this.radianceBuf = resolved.buffer; reprojDirty ||= resolved.changed; resolveDirty ||= resolved.changed; exposeDirty ||= resolved.changed;

      const mt = this.ensureBuffer(this.meterBuf, METER_WORDS * 4, storage | GPUBufferUsage.COPY_SRC, 'Light exposure meter');
      this.meterBuf = mt.buffer; exposeDirty ||= mt.changed;

      if (!this.readbackBuf) {
        this.readbackBuf = this.device.createBuffer({ label: 'Light stats readback', size: 16 + 4 * (BIN_TOTAL_WORDS + TAIL_WORDS), usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      }

      const sc = this.ensureBuffer(this.screenBuf, 4 * (1 + pixels), storage | GPUBufferUsage.COPY_SRC, 'Developed light screen');
      this.screenBuf = sc.buffer; exposeDirty ||= sc.changed; presentDirty ||= sc.changed;

      this.device.queue.writeBuffer(this.viewsBuf, 0, uploadViews);
      this.viewsWhole = wholeNumbers(uploadViews);
      let matterBytes = 0;
      if (!this.staging) for (const [store, buffer] of [[volumes, this.buffers.volumes!], [volumes.sky, this.buffers.skies!]] as const) for (const { vec4, data } of store.writes()) {
        this.device.queue.writeBuffer(buffer, 16 * vec4, data as Float32Array<ArrayBuffer>);
        matterBytes += data.byteLength;
        this.volumeWrites++;
      }
      if (uploadMatter) {
        this.device.queue.writeBuffer(this.buffers.prims!, 0, matter.primitives);
        matterBytes += matter.primIndex.byteLength + matter.primitives.byteLength;
      }
      if (!hasGpuSurfaceHits && matter.hasSurfaceHits && (uploadMatter || this.gpuSurfaceHitsWritten)) {
        this.device.queue.writeBuffer(this.surfaceHitsBuf, 0, matter.surfaceHits);
        matterBytes += matter.surfaceHits.byteLength;
        this.hitsNew = true;
        this.gpuSurfaceHitsWritten = false;
      }

      if (binDirty || !this.binGroup) {
        this.binGroup = groupOf(this.device, this.pipes.layouts.bin, [
          this.binUniform, this.viewsBuf, this.buffers.index!, this.buffers.prims!, this.projBuf, this.tileMetaBuf, this.tileDataBuf, this.ptAccumBuf,
        ], UNIFORM_ALIGN_BYTES);
      }
      if (composeDirty || !this.composeGroup) {
        this.composeGroup = groupOf(this.device, this.pipes.layouts.compose, [
          this.composeUniform, this.viewsBuf, this.tileDataBuf, this.buffers.prims!,
          this.spacesBuf, this.surfaceHitsBuf, this.sparseBuf, this.buffers.volumes!, this.buffers.skies!,
        ], UNIFORM_ALIGN_BYTES);
      }
      if (reprojDirty || !this.reprojectGroup) {
        this.reprojectGroup = groupOf(this.device, this.pipes.layouts.reproject, [
          this.reprojectUniform, this.historyBuf, this.surfaceHitsBuf, this.radianceBuf, this.sparseBuf,
        ], UNIFORM_ALIGN_BYTES);
      }
      if (resolveDirty || !this.resolveGroup) {
        this.newHitsGroup = undefined;
        this.resolveGroup = groupOf(this.device, this.pipes.layouts.resolve, [
          this.resolveUniform, this.sparseBuf, this.surfaceHitsBuf, this.historyBuf, this.radianceBuf, this.tileMetaBuf, this.tileDataBuf, this.buffers.volumes!,
        ], UNIFORM_ALIGN_BYTES);
      }
      if (exposeDirty || !this.exposeGroup) {
        this.exposeGroup = groupOf(this.device, this.pipes.layouts.expose, [
          this.exposeUniform, this.radianceBuf, this.meterBuf, this.screenBuf,
        ], UNIFORM_ALIGN_BYTES);
      }
      if (presentDirty || !this.presentGroup) {
        this.presentedBuf = this.screenBuf;
        this.presentGroup = this.presents(this.screenBuf!);
      }
      return matterBytes;
    }, fault);
  }

  private get liveSweep(): RaySweep {
    const last = this.liveSweeps.at(-1)!;
    return this.liveRound === 0 ? this.liveSweeps[this.livePhase] ?? last : { stride: last.stride, rays: 'next', share: 1 };
  }

  private lightInOldBands({ spaces }: FlatScene, { bands, revision }: FrameLight): boolean {
    if (this.askedBands?.revision !== revision) this.askedBands = { revision, key: bandsKey(bands) };
    const { key } = this.askedBands;
    return (spaces as LuminousSpace[]).some(({ light }) => light?.bands !== undefined && light.bands !== key);
  }

  prepare(
    frame: FlatFrame,
    view: FlatView,
    hosts: Hosts<FlatFrame>,
    light: FrameLight,
    mode: LightMode,
    wake: () => void,
  ): Result<boolean, ScreenFault> {
    this.means.looks.frame();
    const startMs = this.beganMs = profileMs();
    const { width, height } = frame.camera;
    const focalPx = cameraFocalPx(frame.camera);
    const tilePx = VT_INTERIOR;
    const limit = Math.min(this.device.limits.maxBufferSize, this.device.limits.maxStorageBufferBindingSize);
    if (!(width > 0 && height > 0 && focalPx > 0)) {
      return failed(fault('Supply positive image dimensions and focal length.'));
    }
    const radianceBytes = width * height * RADIANCE_PIXEL_BYTES;
    const screenBytes = 4 * (1 + width * height);
    if (Math.max(radianceBytes, screenBytes) > limit) {
      return failed(fault('Reduce the image size to fit the device storage limit.'));
    }

    if (this.shownReady && this.lightInOldBands(frame.scene, light)) return succeeded(frame.force);

    const gain = light.gain;
    const exact = this.exactMode;
    this.collector.light.observe(light.observation);
    this.collector.light.bands = light.bands;
    this.collector.light.gain = light.gain;
    this.collector.dark = mode === 'dark-matter';

    this.wakeNow = wake;
    if (this.shownReady) this.sky.open();
    this.skyWay = this.passage.next({ inSystem: this.collector.inSystem(frame), leaps: this.leaps.see(snapshotCamera(frame.camera, frame.frames), frame.frames),
      galaxyShown: this.shownReady && !!this.deep && !!this.uploadedMatter?.customBlocks.some(({ hookId }) => hookId === GALAXY_HOOK), program: !!this.sky.pipeline, whole: this.sky.complete });
    this.collector.skyWay = this.skyWay;
    // source: OURS, room for the finer tiles is asked for when the coarse sky stands, so never for a sky that the day outshines
    if (!this.collector.inSystem(frame)) this.collector.skyFiner = NO_FINER;
    else if (this.sky.complete && !this.staging && this.buffers.volumes && profileMs() >= this.finerAskedMs + FINER_ASKED_MS) {
      this.finerAskedMs = profileMs();
      this.collector.skyFiner = finerRooms(this.collector.skyFiner, this.buffers.volumes.size, 16 * this.arenas.volumes.vec4s, this.collector.skySlots);
    }
    this.sheets.choose(seenNebulae(frame.scene.spaces, view, focalPx));
    this.collector.cloudsKey = this.collector.clouds.step(this.held.map(body => ({ id: body.id, whole: this.bodies.whole(body) })), frame.passing);
    const news = this.collector.matterSignature(frame, hosts);
    const standing = [width, height, hosts.surfaceRevision, cameraViewKey(frame.camera), Math.max(1, rayReading(mode)), exact ? 'exact' : 'live', light.revision].join('/');
    const sameEye = this.standing === standing && !!this.uploadedMatter, eye = [width, height, cameraViewKey(frame.camera)].join();
    this.standsStill = this.lastEye === eye;
    this.lastEye = eye;
    const sight = [eye, rayReading(mode), light.revision].join('/'), sameSight = this.hitsEye === sight && !!this.uploadedMatter;
    this.hitsEye = sight;
    this.standing = standing;
    if (this.liveRound > 0 || this.liveSettled) this.skyAfter = this.nearMatter;
    const nearer = news.replace(FAR_WEB, ''), sameNear = this.nearMatter === nearer;
    // source: OURS, far tiles that come while the first whole picture of a standing eye is drawn wait for its end; what is nearer waits until the last that came stands whole, and maps that are being made come together
    // source: OURS, a picture that new matter has cut short is not cut short a second time: the next matter waits until every pixel has had its ray
    const sinceTakenMs = profileMs() - this.takenMs, gathered = this.liveRound > 0 || !this.cutShort && (this.covered && (!this.sheets.waiting || sinceTakenMs >= GATHER_MS) || sinceTakenMs >= HELD_MS);
    // source: OURS, ground that comes piece by piece under a standing eye is no other eye: while it came, all matter was let in at once, and no picture came to its end
    if (news === this.uploadedMatterKey) this.owedFromMs = undefined; else this.owedFromMs ??= profileMs();
    const owedMs = this.owedFromMs === undefined ? 0 : profileMs() - this.owedFromMs;
    this.stats.lightOwedMs = owedMs;
    const holds = sameSight && !exact && !!this.liveSceneKey && !this.liveSettled && owedMs < LET_IN_MS && (sameNear ? this.liveRound === 0 : !gathered);
    if (!holds && !this.staging) this.nearMatter = nearer;
    this.owed = holds && news !== this.uploadedMatterKey;
    const comes = this.stageMatter(frame, hosts, holds ? this.uploadedMatterKey : news, limit, exact);
    if (!comes.ok) return comes;
    if (this.staging) {
      wake();
      if (!this.uploadedMatter || this.staging.scene.bands !== this.uploadedBands) return succeeded(frame.force);
    }
    this.owed ||= !!this.staging;
    const matterSig = this.uploadedMatterKey, uploadMatter = comes.value;
    this.skyShown = this.skyWay === 'sky';
    // source: OURS, a live picture does all that it would do without the kept sky, and a tile that has come adds its own request to that
    const sky = this.skyShown ? 'sky ' + this.sky.turn : 'live', world = holds && sameEye && !uploadMatter ? this.liveSceneKey : [matterSig, standing, this.measures.finished, this.fills.finished].join('/');
    const sceneKey = exact ? world + '/' + sky : world;
    const key = [sceneKey, mode, gain, mode === 'light' ? this.chain?.turn : 0].join('/');

    if (this.shownReady && (this.shownWidth !== width || this.shownHeight !== height)) {
      this.shownReady = false;
      this.shownKey = undefined;
      this.hasHistory = false;
      this.carriedMoment = undefined;
      this.lastSnap = undefined;
      this.liveSceneKey = '';
      this.liveSettled = false;
      this.completedExact = undefined;
      this.pendingExact = undefined;
    }

    const { gatherMs, packMs } = this.packing;
    this.packing = { gatherMs: 0, packMs: 0 };
    if (!this.uploadedMatter || !this.uploadedBands || !this.uploadedChannels) return succeeded(false);

    if (!this.staging) this.arenas.volumes.refresh(frame.scene.volumes, this.collector.bodyBlocks);

    this.syncBodies(hosts.volumeShaderParts(), this.uploadedMatter.customBlocks, hosts.expectedBodies(frame.bodies), wake, frame.scene.spaces, hosts.expectedBodies(frame.ahead));
    const spaces = this.drawn, spaceRuns = spaces.length, drawnKey = [...this.deep ? ['galaxies'] : [], ...new Set(spaces.map(({ program }) => program.key))].join(' ');

    const matter = this.uploadedMatter, measuring = !this.staging && (this.fills.waiting(matter, this.arenas.volumes, this.buffers.volumes) || this.measures.waiting(matter, this.arenas.volumes));
    if (measuring) wake();
    const bands = this.uploadedBands;
    const channels = this.uploadedChannels;
    const layoutRes = computeBinLayout(width, height, tilePx, matter.primitiveCount, matter.generalCount, limit);
    if (!layoutRes.ok) return failed(fault(layoutRes.error.kind === 'outside-law' ? layoutRes.error.says : JSON.stringify(layoutRes.error)));
    const binLayout = layoutRes.value;
    const binPlan = planBinDispatches(binLayout);
    const geom: FrameGeometry = {
      width,
      height,
      focalPx,
      tilePx,
      tilesX: binLayout.tilesX,
      tilesY: binLayout.tilesY,
      tileCount: binLayout.tileCount,
      binLayout,
      binPlan,
    };
    const rowChunkCount = planRowDispatches(width, height).length;
    const matterView = this.matterViews.of(view, frame), { rows: viewRows } = matterView;
    const viewFloats = viewRows.count > 0
      ? viewRows.floats.subarray(0, viewRows.count * viewRows.stride)
      : defaultViewRows({ width, height, focalPx });
    this.sea = this.seaPlaced(viewFloats, viewRows.stride);
    this.rim = this.rimPlaced(frame.scene.spaces, view, focalPx);
    this.skyFrame = this.buffers.volumes && this.buffers.prims ? { matter, views: viewFloats, focalPx, width, height, volumes: this.arenas.volumes, buffer: this.buffers.volumes, nowS: profileMs() / 1000,
      light: [light.revision, this.fills.finished, this.measures.finished, ...this.collector.skyLight(frame)].join('/'), makes: !!this.deep && (!this.staging || !this.buffers.copiesVolumes), whole: this.skyAfter === this.nearMatter } : undefined;
    if (this.skyFrame) this.sky.plan(this.skyFrame);
    const hasGpuSurfaceHits = hosts.hasSurfaceHitEncoders;
    const currSnap = snapshotCamera(frame.camera, frame.frames);
    const nowS = frame.passing?.nowS, rebuild = nowS !== undefined && this.bins.due(nowS);

    if (exact) {
      if (this.pendingExact && this.pendingExact.sceneKey !== sceneKey) {
        this.pendingExact = undefined;
      }
      if (!this.pendingExact) {
        if (key === this.shownKey && !uploadMatter && !rebuild && !measuring && !this.sky.working && !this.dueLook) {
          this.recordPageStats(startMs, gatherMs, packMs, 0, 0, matter.primitiveCount, binLayout.maxPtSlots, 1, true, true);
          return succeeded(frame.force);
        }
        if (this.completedExact && this.completedExact.sceneKey === sceneKey && !uploadMatter && !rebuild) {
          this.scheduled = {
            geom: this.completedExact.geom,
            matter,
            bands,
            channels,
            mode,
            gain,
            key,
            sceneKey,
            exact: true,
            spaces,
            runBin: false,
            runReproject: false,
            resetHistory: false,
            firstTile: 0,
            tileBatch: 0,
            stride: 1,
            phase: 0,
            round: 0,
            runResolve: this.dueLook,
            finishes: true,
            reexposeOnly: true,
            prevSnap: this.lastSnap,
            currSnap,
            frames: frame.frames,
            hasGpuSurfaceHits,
            settledAfter: true,
          };
          this.recordPageStats(startMs, gatherMs, packMs, 0, 0, matter.primitiveCount, binLayout.maxPtSlots, 1, true, true);
          return succeeded(true);
        }
        this.pendingExact = {
          geom,
          bands,
          channels,
          sceneKey,
          key,
          mode,
          gain,
          nextTile: 0,
          round: 0,
          rounds: matter.customCount > 0 ? LIGHT_ROUNDS : 1,
          dispatches: 0,
        };
      } else {
        this.pendingExact.key = key;
        this.pendingExact.mode = mode;
        this.pendingExact.gain = gain;
      }

      const job = this.pendingExact;
      const firstTile = job.nextTile;
      const sliceCap = exactTilesPerSlice(geom.tilePx, matter.generalCount, matter.lampCount, matter.customCount);
      const tileBatch = Math.min(sliceCap, geom.tileCount - firstTile);
      const finishes = firstTile + tileBatch >= geom.tileCount;
      const composeChunks = planComposeDispatches(firstTile, tileBatch, geom.tilePx, 1, matter.generalCount, matter.lampCount, matter.customCount);

      const upStart = profileMs();
      this.bins.nowS = firstTile === 0 ? nowS : undefined;
      const uploaded = this.ensureFrameBuffers(geom, viewFloats.byteLength, matter, uploadMatter, viewFloats, hasGpuSurfaceHits, composeChunks, 1, spaceRuns, rowChunkCount);
      const uploadMs = profileMs() - upStart;
      if (!uploaded.ok) return uploaded;

      this.scheduled = {
        geom,
        matter,
        bands,
        channels,
        mode: job.mode,
        gain: job.gain,
        key: job.key,
        sceneKey: job.sceneKey,
        exact: true,
        spaces,
        runBin: firstTile === 0,
        runReproject: false,
        resetHistory: false,
        firstTile,
        tileBatch,
        stride: 1,
        phase: 0,
        round: job.round,
        runResolve: finishes,
        finishes,
        reexposeOnly: false,
        prevSnap: this.lastSnap,
        currSnap,
        frames: frame.frames,
        hasGpuSurfaceHits,
        settledAfter: finishes,
      };
      if (!finishes || job.round + 1 < job.rounds) wake();
      this.recordPageStats(startMs, gatherMs, packMs, uploadMs, uploaded.value, matter.primitiveCount, binLayout.maxPtSlots, 1, true, finishes);
      return succeeded(true);
    }

    const sameLiveScene = this.liveSceneKey === sceneKey && !uploadMatter && !rebuild;
    if (sameLiveScene && this.liveSettled && sky === this.skySeen) {
      if (key === this.shownKey && !this.sky.working && !this.dueLook) {
        this.recordPageStats(startMs, gatherMs, packMs, 0, 0, matter.primitiveCount, binLayout.maxPtSlots, this.liveSweep.stride, false, true);
        return succeeded(frame.force);
      }
      this.scheduled = {
        geom,
        matter,
        bands,
        channels,
        mode,
        gain,
        key,
        sceneKey,
        exact: false,
        spaces,
        runBin: false,
        runReproject: false,
        resetHistory: false,
        firstTile: 0,
        tileBatch: 0,
        stride: 1,
        phase: 0,
        round: 0,
        runResolve: this.dueLook,
        finishes: true,
        reexposeOnly: true,
        prevSnap: this.lastSnap,
        currSnap,
        frames: frame.frames,
        hasGpuSurfaceHits,
        settledAfter: true,
      };
      this.recordPageStats(startMs, gatherMs, packMs, 0, 0, matter.primitiveCount, binLayout.maxPtSlots, this.liveSweep.stride, false, true);
      return succeeded(true);
    }

    const estimate = liveRaysPerFrame(matter.generalCount, matter.lampCount, matter.customCount), roundStride = chooseLiveStride(geom.tileCount, this.liveStride);
    const isNewScene = !sameLiveScene, rested = this.liveSettled, wasWhole = this.liveRound > 0 || rested;
    const seenBy = [width, height, rayReading(mode), light.revision].join(), viewed = [seenBy, cameraViewKey(frame.camera)].join(), sameView = this.viewed === viewed;
    // source: OURS, a cover whose tiles wait for their first ray goes on over a change whose places are known
    const covering = sameView && this.liveBlank && !this.keepsWhole && !this.mainCovered;
    const blank = !this.hasHistory || this.liveBlank && !covering && (sameView || !this.keepsWhole) || this.seenBy !== seenBy;
    this.seenBy = seenBy;
    this.viewed = viewed;
    const eyeKey = cameraViewKey(frame.camera);
    if (this.stood.key !== eyeKey) {
      this.stats.lightEyeStep = keyStep(this.stood.key, eyeKey);
      this.stats.lightRestartsStood = this.stats.lightStoodFrames = this.stats.lightStoodFreeMs = 0;
      this.stood = { key: eyeKey, atMs: startMs, rayMs: this.stats.lightRayMs };
      this.stats.lightEveryPixelMs = this.stats.lightEveryPixelRayMs = this.stats.lightSettledMs = 0;
    }
    this.stats.lightStoodMs = startMs - this.stood.atMs;
    this.stats.lightStoodRayMs = this.stats.lightRayMs - this.stood.rayMs;
    const read = isNewScene ? this.renewed.since(this.packed!, matterView, colour => `${this.fills.done(colour)}/${this.measures.done(colour)}`, (hookId, space) => (DEEP.has(hookId) ? this.deep && 'galaxies' : spaces.find(({ frame }) => frame === space)?.program.parts.find(part => part.hookId === hookId)?.id)) : undefined;
    const found = this.outOfStep ? undefined : read;
    const torn = this.outOfStep;
    if (isNewScene) this.outOfStep = false;
    const goesOn = sameView && this.hasHistory && (found === 'goes on' || found?.length === 0), places = found === 'goes on' ? undefined : found && apart(found.map(rect => onTiles(rect, geom))), resetHistory = !goesOn && (blank || isNewScene && sameView && !places);
    const renew = goesOn ? [] : sameView && !blank ? places : undefined, stays = isNewScene && renew?.length === 0;
    const seen = { eye: [eyeKey, width, height].join(), program: drawnKey, choice: CHOICE.exec(matterSig)?.[1] ?? '', matter: matterSig.replace(CHOICE, ''), ground: String(hosts.surfaceRevision) };
    // source: OURS, where places of matter are renewed in this picture the tile waits for the next one; where all rays begin anew they read it as it is
    const skyNews = sky !== this.skySeen, skyWaits = skyNews && (isNewScene ? !!renew?.length : torn), skyAdds = skyNews && !skyWaits && sameView && this.hasHistory && (!isNewScene || stays);
    if (skyWaits) wake(); else this.skySeen = sky;
    const cause = RESTARTS.find(cause => cause === 'rest' || seen[cause] !== this.lastSeen?.[cause])!;
    if (isNewScene) {
      this.lastSeen = seen;
      this.takenMs = startMs;
      this.pagesRenew = !sameEye && sameView && !goesOn && !stays;
      this.liveSceneKey = sceneKey;
      if (!places && !goesOn) this.costly = this.nearMatter ?? '';
      else if (places && sharePx(places, width, height) > COST_SHARE) this.costly = `${++this.costs}/${this.nearMatter}`;
    }
    const cost = [this.costly, hosts.surfacesThere, geom.tileCount, drawnKey, spaceRuns, this.eyeJumps.see(currSnap, frame.frames)].join('/'), sweepsFor = (tiles: number) => raySweeps(Math.ceil(tiles), geom.tilePx, roundStride, perTile => this.batch.room(perTile, estimate));
    const worlds = this.held.length > 0;
    const matterNow = matterKind(matter.customBlocks, this.skyShown && this.sky.pipeline ? [keptSkyPart] : this.deep ? OWN_PARTS : [], spaces), kind = worlds ? [matterNow, hosts.surfacesThere ? 'solids' : '', geom.tileCount].join('/') : cost;
    if (isNewScene && (this.renewed.recent().at(-1)?.atMs ?? -Infinity) >= startMs) this.batch.changes();
    this.batch.comes({ fineness: 0, tiles: geom.tileCount, stands: sameView });
    if (this.cost !== cost) { this.cost = cost; this.costView++; if (worlds) this.batch.changes(); }
    if (found === 'goes on' && goesOn || stays && !sameEye) {
      this.liveSettled = false;
      this.liveRound = Math.min(this.liveRound, LIGHT_ROUNDS - CATCH_ROUNDS);
      if (hasGpuSurfaceHits) {
        // source: reproject.wgsl renewPicture, pixels anywhere may have lost their ray, and only the round after the running one is sure to pass over all of them
        this.roundsToFill = 2;
        if (isNewScene) {
          // source: OURS, a cover of the frame that is on its way ends first, or one would never end where the ground changes in every frame
          const under = this.catching.find(({ tiles, sweeps }) => tiles === geom.tileCount && !!sweeps);
          if (under) this.coverAgain ||= under.phase + under.cursor > 0;
          else this.catching = [this.place([0, 0, width, height], geom, this.coversOf(sweepsFor(geom.tileCount)))];
        }
      }
    } else if (isNewScene && !stays) {
      // source: OURS, before every pixel has had its first ray no change begins the round anew: its places wait behind the cover, each then in turn with a sweep of the round, and the whole frame gets a cover alone
      const first = sameView && this.liveRound === 0, waiting = renew && (first || this.mainCovered) ? apart([...this.catching.map(({ rect }) => rect), ...renew], Infinity).map(rect =>
        this.catching.find(one => covers(one.rect, rect) && !renew.some(own => covers(rect, own))) ?? this.place(rect, geom, first && sharePx([rect], width, height) >= CATCH_SHARE ? this.coversOf(sweepsFor(geom.tileCount)) : undefined)) : undefined;
      this.liveSettled = false;
      if (sameView) {
        const thrown = this.raysHeld * (renew ? sharePx(renew, width, height) : 1);
        this.raysHeld -= thrown;
        this.stats.lightRenewals++;
        this.stats.lightRaysThrown += thrown;
        this.stats.lightThrownMs += thrown * this.stats.lightRayMs / Math.max(1, this.stats.lightRaysSent);
      } else this.raysHeld = 0;
      if (waiting && (first || waiting.reduce((sum, { tiles }) => sum + tiles, 0) <= CATCH_SHARE * geom.tileCount)) {
        this.catching = waiting;
        this.liveRound = Math.min(this.liveRound, LIGHT_ROUNDS - CATCH_ROUNDS);
      } else {
        this.catching = [];
        this.coverAgain = this.frameTurn = false;
        this.batch.open(kind, matter.customCount > 0, worlds, matterNow);
        this.liveSweeps = sweepsFor((renew ? sharePx(renew, width, height) : 1) * geom.tileCount);
        this.livePhase = 0;
        this.liveRound = 0;
        this.stats.lightRestarts++;
        if (torn) this.stats.lightRestartsTorn++;
        this.cutShort = sameView && !wasWhole;
        this.stats[RESTART_COUNTS[cause]]++;
        this.stats.lightRestartsStood++;
        this.stats.lightEveryPixelMs = this.stats.lightEveryPixelRayMs = 0;
        if (this.liveTileCursor >= geom.tileCount) this.liveTileCursor = 0;
        this.liveSweepStart = this.liveTileCursor;
        // source: OURS, a galaxy that comes round the eye changes every ray but no body, and the whole picture without it says more than a sixteenth of the pixels with it
        this.keepsWhole = !!places && sameView && spaceRuns > 0 && (this.keepsWhole || !this.liveBlank && wasWhole);
        this.liveBlank = resetHistory || this.keepsWhole;
        this.sweptOnce &&= !!renew;
      }
    }
    if (skyAdds) {
      this.liveSettled = false;
      this.liveRound = Math.min(this.liveRound, LIGHT_ROUNDS - CATCH_ROUNDS);
      this.roundsToFill = 2;
    }

    // source: OURS, a place of new matter gets its rays once the frame is whole at the coarsest lattice, and only between two sweeps of the frame: the picture is shown at the end of a sweep, and half a sweep would show the edges of its tiles
    const catching = this.mainCovered && !this.frameTurn && this.liveTileCursor === this.liveSweepStart ? this.catching[0] : undefined, area = catching?.area, tiles = catching?.tiles ?? geom.tileCount;
    this.batch.open(catching ? kind + PLACE + catching.id : kind, matter.customCount > 0, worlds, matterNow);
    if (catching) catching.sweeps ??= sweepsFor(tiles);
    else if (!this.mainCovered && this.livePhase === 0) {
      // source: OURS, a first sweep that was planned finer while rays were cheap goes on with one ray a tile where they have become dear, so that no tile has a second before all have one
      const now = sweepsFor(geom.tileCount);
      if (now[0]!.stride > this.liveSweep.stride) this.liveSweeps = now;
    }
    const { lists, costView } = this, spread = tileSpread(tiles, area?.wide ?? geom.tilesX), waits = !!lists && !lists.ready(costView, geom.tileCount);
    const idle = this.liveSettled, firstTile = catching ? catching.cursor : this.liveTileCursor, sweepStart = catching ? 0 : this.liveSweepStart;
    const roundNow = catching ? 0 : this.liveRound, phaseNow = catching ? 0 : this.livePhase;
    const tileAt = tileOrder(tiles, spread, geom.tilesX, area);
    const filling = this.roundsToFill > 0;
    const weight = lists && ((place: number) => lists.weight(costView, tileAt(place)));
    let sent: SentTiles[] = [];
    const composeChunks: RayChunk[] = [], sendings = [{ sent, first: 0 }];
    this.filling.frame(startMs, isNewScene || !sameView);
    // source: OURS, one batch alone is kept small in fear of a dear ray, and most of a frame went by with an idle chip: a standing eye has several, each a submission of its own with the bound of one
    const freeClocks = this.wall?.free ?? this.clocks.filter(({ available }) => available).length, roomMs = this.filling.roomMs(startMs);
    // source: OURS, the frame that ends a sweep also draws the whole picture, so that last batch goes in a frame of its own
    const another = (cursor: number) => {
      const left = cursor < sweepStart ? sweepStart - cursor : tiles - cursor + sweepStart;
      if (due && left <= (sent.at(-1)?.count ?? 0)) return false;
      const each = sendings.map(one => this.batch.expectedMs(one.sent)), sum = each.reduce((ms, one) => ms + one, 0);
      if (!sameView || isNewScene || !this.batch.timed || sendings.length >= Math.min(MOST_SENDINGS, freeClocks) || sum + Math.max(...each) > roomMs) return false;
      sendings.push({ sent: sent = [], first: composeChunks.length });
      return true;
    };
    // source: OURS, what a standing eye sees changes only at the end of a sweep, and passes from one whole picture into the next
    const stands = sameView && this.hasHistory && !this.liveBlank, due = this.passed >= 1;
    let raysAsked = 0, endsRound = false, whole = false, more = !idle && !waits, sweep = catching ? catching.sweeps![catching.phase]! : this.liveSweep, activeStride = sweep.stride, stillCoarse = 1;
    // source: waters/corners LitCorners, of all that a hit names only the triangles of the water lie in a table of the light, and its hits are drawn from the corners that stand there: only hits older than that table are of another moment
    this.outOfStep ||= hasGpuSurfaceHits && more && !this.takesHits && this.hitsOf !== this.tablesSent;
    while (more) {
      const at = catching ? catching.cursor : this.liveTileCursor, ahead = (at < sweepStart ? sweepStart : tiles) - at;
      this.batch.comes({ fineness: finenessOf(sweep, roundNow), tiles, stands: sameView });
      if (sent.length && this.batch.leaves(raysPerTile(geom.tilePx, sweep.stride), estimate, sent) < sent.reduce((sum, { rays }) => sum + rays, 0) / RUN_SHARE && !another(at)) break;
      // source: MEASURED at 960 x 600 (31 December 2026), a pixel that has its ray already costs almost as much to pass over as a ray of the sky: 583,000 looked at for 109,000 rays took 117 ms, as many rays without such pixels 30
      const { stride, rays, share } = sweep, phase = catching ? 0 : this.livePhase, perTile = raysPerTile(geom.tilePx, stride);
      const run = this.batch.next(at, ahead, perTile, estimate, weight, sent);
      sent.push(run);
      composeChunks.push(...run.passes.flatMap(({ first, count }) => this.timesRays
        ? [{ firstTile: first, tileBatch: count }]
        : planComposeDispatches(first, count, geom.tilePx, stride, matter.generalCount, matter.lampCount, matter.customCount)).map(({ firstTile: first, tileBatch }) => ({ firstTile: first, tileBatch, stride, phase, rays })));
      raysAsked += run.count * perTile * share;
      activeStride = Math.min(activeStride, stride) as RaySweep['stride'];
      stillCoarse = this.liveRound ? 1 : this.liveSweep.stride;
      const cursor = at + run.count >= tiles ? 0 : at + run.count, swept = cursor === sweepStart;
      if (swept) this.stats.lightSweepsSent++;
      whole = swept;
      if (catching) {
        catching.cursor = cursor;
        if (swept && ++catching.phase === catching.sweeps!.length) {
          this.catching = this.catching.slice(1);
          if (this.coverAgain && tiles === geom.tileCount) this.catching = [this.place([0, 0, width, height], geom, this.coversOf(catching.sweeps!)), ...this.catching];
          this.coverAgain &&= tiles !== geom.tileCount;
          this.frameTurn = true;
        }
        more = swept ? !(stands && due) && this.catching[0] === catching && sameView && this.timesRays && this.batch.timed : another(cursor);
        if (more) sweep = catching.sweeps![catching.phase]!;
        continue;
      }
      endsRound = swept && phase + 1 >= (roundNow ? stride ** 2 : this.liveSweeps.length);
      if (endsRound && this.roundsToFill) this.roundsToFill--;
      if (endsRound) { this.rounds++; this.cutShort = false; }
      if (endsRound) this.liveRound = measuring && roundNow + 1 >= LIGHT_ROUNDS ? 1 : roundNow + 1;
      this.sweptOnce ||= endsRound;
      if (swept) {
        this.frameTurn = false;
        this.livePhase = endsRound ? 0 : phase + 1;
        if (endsRound || !this.keepsWhole) this.liveBlank = this.keepsWhole = false;
      }
      this.liveTileCursor = cursor;
      more = run.count === ahead ? !(swept && (stands && due || this.catching.length)) && !endsRound && sameView && this.timesRays && this.batch.timed : another(cursor);
      sweep = this.liveSweep;
    }
    const settledAfter = idle || endsRound && !measuring && !this.catching.length && roundNow + 1 >= (matter.customCount > 0 ? LIGHT_ROUNDS : 1);

    const upStart = profileMs();
    this.bins.nowS = isNewScene ? nowS : undefined;
    const uploaded = this.ensureFrameBuffers(geom, viewFloats.byteLength, matter, uploadMatter, viewFloats, hasGpuSurfaceHits, composeChunks, activeStride, spaceRuns, rowChunkCount);
    const uploadMs = profileMs() - upStart;
    if (!uploaded.ok) return uploaded;

    if (endsRound && !roundNow) {
      this.stats.lightEveryPixelMs = startMs - this.stood.atMs;
      this.stats.lightEveryPixelRayMs = this.stats.lightRayMs - this.stood.rayMs;
    }
    if (!settledAfter) this.stats.lightSettledMs = 0;
    else if (!this.liveSettled) this.stats.lightSettledMs = startMs - this.stood.atMs;
    this.liveSettled = settledAfter;
    if (waits && !idle) this.stats.lightFramesWaited++;
    this.raysHeld += raysAsked;
    if (raysAsked > 0) mark('first ray of light');
    if (rested && !idle) this.unsettledMs = startMs;
    const heldMs = startMs - Math.max(this.shownMs, this.stood.atMs, this.unsettledMs), first = this.shownMs < this.stood.atMs;
    const shows = !this.liveBlank && (!stands || whole && due || settledAfter) || raysAsked > 0 && (!this.shownReady || whole) && heldMs >= (first ? FIRST_HELD_MS : HELD_MS);
    if (shows && spaceRuns) mark('shown: ' + [...new Set(this.drawn.flatMap(({ program }) => program.parts.map(({ id }) => id)))].join(' + '));
    if (shows) { mark('first light shown'); this.shownMs = startMs; this.shownScene = this.liveSceneKey; }
    if (isNewScene && sameView && !stays) this.coverFromMs ||= startMs;
    if (!stands) this.coverFromMs = 0;
    if (this.coverFromMs && whole && this.covered) {
      this.stats.lightCoverMs = Math.max(this.stats.lightCoverMs, startMs - this.coverFromMs);
      this.coverFromMs = 0;
    }
    if (shows && this.coverFromMs && startMs - this.coverFromMs >= HELD_MS) this.stats.lightShownMixed++;
    this.stats.lightRaysSent += raysAsked;
    this.stats.lightBatchRays = Math.round(Math.max(...sendings.map(one => one.sent.reduce((sum, { rays }) => sum + rays, 0))));
    this.stats.lightBatchWaitMs = this.batch.waitsMs;
    this.stats.lightBatchHeldMs = this.batch.heldMs(Math.min(...sendings.flatMap(one => one.sent.map(({ perTile }) => perTile))));
    this.stats.lightStoodFrames++;
    this.stats.lightStoodFreeMs += Math.max(this.filling.turnMs, this.batch.timed ? sendings.reduce((sum, one) => sum + this.batch.expectedMs(one.sent), 0) : 0);

    const runReproject = isNewScene && !renew;

    this.scheduled = {
      geom,
      matter,
      bands,
      channels,
      mode,
      gain,
      key,
      sceneKey,
      exact: false,
      spaces,
      runBin: isNewScene,
      runReproject,
      renew: skyAdds ? [[0, 0, width, height]] : renew,
      behindM: skyAdds ? SKY_FROM_M : this.renewed.behindM,
      outshinesWm2Sr: skyAdds ? outshinesEveryGalaxyWm2Sr(channels) : 0,
      resetHistory,
      firstTile,
      tileBatch: composeChunks.length,
      composeChunks,
      spread,
      area,
      tileAt,
      fills: idle || !filling && (endsRound || roundNow > 0) ? 1 : Math.max(activeStride, stillCoarse),
      stride: activeStride,
      phase: phaseNow,
      round: roundNow,
      runResolve: shows,
      finishes: shows,
      passes: stands,
      reexposeOnly: false,
      prevSnap: this.lastSnap,
      currSnap,
      frames: frame.frames,
      hasGpuSurfaceHits,
      settledAfter,
      sendings: sendings.flatMap(({ sent: tiles, first }, i) => {
        if (!tiles.length) return [];
        const chunks = composeChunks.slice(first, sendings[i + 1]?.first), passesOf = chunks.map(({ firstTile: at, tileBatch: count }) => ({ first: at, count }));
        return [{ chunks: chunks.length, sent: { ...tiles[0]!, fineness: Math.min(...tiles.map(({ fineness }) => fineness)), perTile: Math.max(...tiles.map(({ perTile }) => perTile)),
          rays: tiles.reduce((sum, { rays }) => sum + rays, 0), count: tiles.reduce((sum, { count }) => sum + count, 0), passes: passesOf } }];
      }),
    };

    if (!settledAfter || this.owed) wake();
    this.recordPageStats(startMs, gatherMs, packMs, uploadMs, uploaded.value, matter.primitiveCount, binLayout.maxPtSlots, activeStride, false, settledAfter);
    return succeeded(true);
  }

  private recordPageStats(
    startMs: number,
    gatherMs: number,
    packMs: number,
    uploadMs: number,
    matterBytes: number,
    primCount: number,
    maxPtSlots: number,
    stride: number,
    exact: boolean,
    settled: boolean,
  ): void {
    this.stats.lightGatherMs = gatherMs;
    this.stats.lightPackMs = packMs;
    this.stats.lightUploadMs = uploadMs;
    this.stats.lightPageMs = profileMs() - startMs;
    this.stats.lightMatterUploadedBytes = matterBytes;
    this.stats.lightPrimitiveCount = primCount;
    this.stats.lightMaxPtSlots = maxPtSlots;
    this.stats.lightStride = stride;
    this.stats.lightExact = exact ? 1 : 0;
    const { tiles, seen, missing, rays, coveredMs, finestMs, longestMs } = this.sky.stats;
    Object.assign(this.stats, { lightSkyTiles: tiles, lightSkySeen: seen, lightSkyMissing: missing, lightSkyShown: Number(this.skyShown), lightSkyRays: rays, lightSkyCoveredMs: coveredMs, lightSkyFinestMs: finestMs, lightSkyLongestMs: longestMs, lightSkyChipBytes: this.sky.chipBytes, lightSkyPageBytes: this.sky.pageBytes });
    this.stats.lightSettled = settled ? 1 : 0;
    this.stats.lightRounds = this.liveRound;
  }

  private runDefaultCamera(
    encoder: GPUCommandEncoder,
    { width, height }: Pick<FrameGeometry, 'width' | 'height'>,
    mode: LightMode,
    exposure: Exposure,
    film: NeutralFilmRecord,
    exposeGroup: GPUBindGroup,
    channels: Channels,
    develops = true,
  ): GpuScreenTarget {
    const toRgb = screenColourMatrix(channels);
    const rowChunks = planRowDispatches(width, height);
    const strideWords = UNIFORM_ALIGN_BYTES / 4;
    const scratch = this.scratchFor(rowChunks.length);
    for (let i = 0; i < rowChunks.length; i++) {
      const chunk = rowChunks[i]!;
      scratch.set(exposeUniformWords(width, height, mode, exposure, film, chunk.rowStart, chunk.rowCount, toRgb), i * strideWords);
    }
    this.device.queue.writeBuffer(this.exposeUniform!, 0, scratch);
    const gx = Math.ceil(width / WORKGROUP_2D);
    const gxMeter = Math.ceil(width / METER_GROUP_PX);
    const pass = encoder.beginComputePass({ label: 'Expose light picture' });
    pass.setPipeline(this.pipes.meterClear);
    pass.setBindGroup(0, exposeGroup, [0]);
    pass.dispatchWorkgroups(Math.ceil(METER_WORDS / WORKGROUP_1D), 1, 1);
    pass.setPipeline(this.pipes.meterBins);
    for (let i = 0; i < rowChunks.length; i++) {
      pass.setBindGroup(0, exposeGroup, [i * UNIFORM_ALIGN_BYTES]);
      pass.dispatchWorkgroups(gxMeter, Math.ceil(rowChunks[i]!.rowCount / METER_GROUP_PX), 1);
    }
    pass.setPipeline(this.pipes.meterSolve);
    pass.setBindGroup(0, exposeGroup, [0]);
    pass.dispatchWorkgroups(1, 1, 1);
    pass.setPipeline(this.pipes.developScreen);
    for (let i = 0; develops && i < rowChunks.length; i++) {
      pass.setBindGroup(0, exposeGroup, [i * UNIFORM_ALIGN_BYTES]);
      pass.dispatchWorkgroups(gx, Math.ceil(rowChunks[i]!.rowCount / WORKGROUP_2D), 1);
    }
    pass.end();
    return { width, height, buffer: this.screenBuf!, meter: this.meterBuf! };
  }

  private encodeBin(encoder: GPUCommandEncoder, geom: FrameGeometry, webSpan: PackedMatter['webSpan']): number {
    const { binLayout, binPlan, focalPx } = geom;
    const strideWords = UNIFORM_ALIGN_BYTES / 4;
    const scratch = this.scratchFor(binPlan.totalDispatches);
    const steps: { pipe: GPUComputePipeline; chunks: readonly DispatchChunk[]; wide?: boolean }[] = [
      { pipe: this.pipes.binClearMeta, chunks: binPlan.clearMeta },
      { pipe: this.pipes.binClearSlots, chunks: binPlan.clearSlots },
      { pipe: this.pipes.binProject, chunks: binPlan.project },
      { pipe: this.pipes.binCountWide, chunks: binPlan.countWide, wide: true },
      { pipe: this.pipes.binAllocTiles, chunks: binPlan.allocTiles },
      { pipe: this.pipes.binAllocPixels, chunks: binPlan.allocPixels },
      { pipe: this.pipes.binScatterDirect, chunks: binPlan.scatterDirect },
      { pipe: this.pipes.binScatterWide, chunks: binPlan.scatterWide, wide: true },
      { pipe: this.pipes.binAccumSlices, chunks: binPlan.accumSlices },
      { pipe: this.pipes.binFinalizePixels, chunks: binPlan.finalizePixels },
    ];
    let slot = 0;
    for (let s = 0; s < steps.length; s++) {
      const { chunks } = steps[s]!;
      for (let i = 0; i < chunks.length; i++) {
        scratch.set(binUniformWords(binLayout, focalPx, chunks[i]!, webSpan, this.uniformWords), slot * strideWords);
        slot++;
      }
    }
    this.device.queue.writeBuffer(this.binUniform!, 0, scratch);

    const pass = encoder.beginComputePass({ label: 'Bin light tiles' });
    let offsetSlot = 0;
    for (let s = 0; s < steps.length; s++) {
      const { pipe, chunks } = steps[s]!;
      if (chunks.length === 0) continue;
      pass.setPipeline(pipe);
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i]!;
        pass.setBindGroup(0, this.binGroup!, [offsetSlot * UNIFORM_ALIGN_BYTES]);
        pass.dispatchWorkgroups(chunk.groupsX, 1, 1);
        offsetSlot++;
      }
    }
    pass.end();
    return offsetSlot;
  }

  encodeCompute(encoder: GPUCommandEncoder, another?: () => GPUCommandEncoder): Result<void, ScreenFault> {
    const slice = this.scheduled;
    if (!slice) return succeeded(undefined);
    this.scheduled = undefined;
    const {
      geom, matter, bands, channels, mode, gain, key, sceneKey,
      exact, spaces, runBin, runReproject, resetHistory, firstTile, tileBatch, stride, phase, round,
      runResolve, finishes, reexposeOnly, prevSnap, currSnap, frames, hasGpuSurfaceHits, sendings, renew: places, spread, area, fills = stride,
    } = slice;

    const hasSurfaceHits = matter.hasSurfaceHits || (hasGpuSurfaceHits && this.gpuSurfaceHitsWritten);
    const useSurfaceMotion = this.carriedMoment !== undefined && this.hitsMoment !== undefined && this.hitsMoment !== this.carriedMoment;
    const { presentedBuf, beforeBuf: before } = this, from = finishes && slice.passes && this.shownReady && this.beforeBuf && presentedBuf && presentedBuf.usage & GPUBufferUsage.COPY_SRC ? presentedBuf : undefined;
    // source: OURS, no frame shows the light of a thing that has moved on, nor of what a thing that has come stands before: its own light needs no ray, so it does not wait for the end of a sweep
    const { hitsNew, lookNew } = this, showsHits = this.keepsEye && !reexposeOnly && (finishes ? hitsNew && !!from : hitsNew || lookNew);
    this.hitsNew = this.lookNew = false;
    // source: OURS, solids are laid again also where no key has changed, as while a part of them is on its way: a ray that ended on what has left since then is asked for again there too
    const laidAnew = hitsNew && !places && !runReproject && !exact && !reexposeOnly && this.hasHistory, renew = laidAnew ? [] : places;
    this.looksOld ||= !!renew?.length;
    if (laidAnew) {
      this.roundsToFill = 2;
      this.liveRound = Math.min(this.liveRound, LIGHT_ROUNDS - CATCH_ROUNDS);
      this.liveSettled = false;
    }
    const hasOpaque = matter.hasOpaque || hasSurfaceHits;
    let binDispatches = 0;
    let composeDispatches = 0;

    const ran = attempt(() => {
      const rowChunks = planRowDispatches(geom.width, geom.height);
      const strideWords = UNIFORM_ALIGN_BYTES / 4;
      const gx = Math.ceil(geom.width / WORKGROUP_2D);

      const store = this.staging ? undefined : this.buffers.volumes;
      if (store && this.fills.waiting(matter, this.arenas.volumes, store)) this.fills.encode(encoder, matter, this.arenas.volumes, store, this.stoodMs);
      else if (store) this.measures.encode(encoder, matter, this.arenas.volumes, store);
      if (this.skyFrame && this.deep && this.buffers.prims && this.buffers.skies) this.sky.encode(encoder, this.skyFrame, this.deep, this.buffers.prims, this.buffers.skies);
      if (slice.composeChunks && slice.tileAt) {
        const unsound = [...this.viewsWhole ? [] : ['the views'], ...wholeNumbers(matter.farRadianceWm2Sr) ? [] : ['the light beyond'], ...this.unsoundThings];
        this.asked.add(slice.composeChunks, slice.tileAt, { table: this.tablesSent, volumes: [this.volumeWrites, this.fills.steps, this.measures.steps].join('/'), unsound });
      }
      if (runBin) {
        binDispatches = this.encodeBin(encoder, geom, matter.webSpan);
      }
      if (!exact && !reexposeOnly) this.lists?.copy(encoder, this.tileDataBuf!, this.costView, geom.tileCount, runBin);

      if (runReproject) {
        const xform = reprojectTransform(prevSnap, currSnap, frames);
        const useHistory = this.hasHistory && xform.valid && !resetHistory;
        const frameIdx = this.liveFrameIndex++;
        const scratch = this.scratchFor(rowChunks.length);
        for (let i = 0; i < rowChunks.length; i++) {
          const chunk = rowChunks[i]!;
          scratch.set(
            reprojectUniformWords(
              geom.width,
              geom.height,
              useHistory,
              !useHistory,
              currSnap.focalPx,
              prevSnap?.focalPx ?? currSnap.focalPx,
              frameIdx,
              hasSurfaceHits,
              xform.prevRightFromCurr,
              xform.prevDownFromCurr,
              xform.prevForwardFromCurr,
              xform.deltaEyePrevCamM,
              chunk.rowStart,
              chunk.rowCount,
              [],
              0,
              useSurfaceMotion,
            ),
            i * strideWords,
          );
        }
        this.device.queue.writeBuffer(this.reprojectUniform!, 0, scratch);
        const pass = encoder.beginComputePass({ label: 'Reproject light radiance' });
        pass.setPipeline(this.pipes.reproject);
        for (let i = 0; i < rowChunks.length; i++) {
          pass.setBindGroup(0, this.reprojectGroup!, [i * UNIFORM_ALIGN_BYTES]);
          pass.dispatchWorkgroups(gx, Math.ceil(rowChunks[i]!.rowCount / WORKGROUP_2D), 1);
        }
        pass.end();
      }

      if (renew && (renew.length || hasSurfaceHits)) {
        const scratch = this.scratchFor(rowChunks.length), still = [0, 0, 0] as const;
        rowChunks.forEach(({ rowStart, rowCount }, i) => scratch.set(reprojectUniformWords(geom.width, geom.height, false, false, currSnap.focalPx, currSnap.focalPx, 0, hasSurfaceHits, still, still, still, still, rowStart, rowCount, renew, slice.behindM, useSurfaceMotion, slice.outshinesWm2Sr), i * strideWords));
        this.device.queue.writeBuffer(this.reprojectUniform!, 0, scratch);
        const pass = encoder.beginComputePass({ label: 'Renew light radiance' });
        pass.setPipeline(this.pipes.renew);
        rowChunks.forEach(({ rowCount }, i) => {
          pass.setBindGroup(0, this.reprojectGroup!, [i * UNIFORM_ALIGN_BYTES]);
          pass.dispatchWorkgroups(gx, Math.ceil(rowCount / WORKGROUP_2D), 1);
        });
        pass.end();
      }

      if (!reexposeOnly && tileBatch > 0) {
        const chunks: readonly (Pick<RayChunk, 'firstTile' | 'tileBatch'> & Partial<RayChunk>)[] = slice.composeChunks ?? planComposeDispatches(firstTile, tileBatch, geom.tilePx, stride, matter.generalCount, matter.lampCount, matter.customCount);
        const frame = {
          width: geom.width,
          height: geom.height,
          tilePx: geom.tilePx,
          lampCount: matter.lampCount,
          hasSurfaceHits,
          hasOpaque,
          focalPx: geom.focalPx,
          farRadianceWm2Sr: matter.farRadianceWm2Sr,
          pxInfoOffset: geom.binLayout.pxInfoOffset,
          ptSlotsOffset: geom.binLayout.ptSlotsOffset,
          customFirst: matter.customFirst,
          customCount: matter.customCount,
        };
        const passes = spaces.length + 1, clockRound = this.renewed.clockRuns(profileMs()) ? 1 + this.rounds % 0xffff : 0;
        const scratch = this.scratchFor(chunks.length * passes);
        const oneCode = exact ? 0 : oneCodeWm2Sr(this.stats.referenceWm2Sr, gain, channels);
        for (const [i, { firstTile: from, tileBatch: batch, stride: step = stride, phase: at = phase, rays }] of chunks.entries()) {
          for (let run = 0; run < passes; run++) {
            const words = composeUniformWords(frame, from, batch, step, at, rays, round, rayReading(mode), { run, runs: spaces.length, frame: spaces[run]?.frame }, spread, area, this.uniformWords, clockRound, oneCode);
            scratch.set(words, (i * passes + run) * strideWords);
          }
        }
        this.device.queue.writeBuffer(this.composeUniform!, 0, scratch);
        this.timing = [];
        this.walled = [];
        const wall = another && sendings?.length ? this.wall : undefined;
        let from = 0, mark: Mark | undefined;
        for (const [n, { chunks: count, sent }] of (sendings?.length ? sendings : [{ chunks: chunks.length, sent: undefined }]).entries()) {
          if (another && (wall ? !mark : n)) encoder = another();
          mark ??= wall?.mark();
          const clock = sent && this.clocks.find(one => one.available && !this.timing.some(({ clock: taken }) => taken === one)), slots = count * passes;
          clock?.begin(slots);
          let whole: GPUComputePassEncoder | undefined;
          for (let k = 0; k < slots; k++) {
            const slot = from + k, pass = clock ? encoder.beginComputePass({ label: batchLabel('Compose light tiles', sent!, Math.floor(k / passes), spaces[slot % passes]?.program.parts.map(({ id }) => id).join(' + ') ?? 'what is no body'), timestampWrites: clock.forPass(k) }) : whole ??= encoder.beginComputePass({ label: 'Compose light tiles' });
            pass.setPipeline(spaces[slot % passes]?.program.pipeline ?? (this.skyShown && this.sky.pipeline || this.deep || this.pipes.compose));
            pass.setBindGroup(0, this.composeGroup!, [slot * UNIFORM_ALIGN_BYTES]);
            const { tileBatch: batch, stride: step = stride } = chunks[Math.floor(slot / passes)]!, blocksPerSide = Math.max(1, Math.floor(geom.tilePx / step));
            pass.dispatchWorkgroups(Math.ceil(batch * blocksPerSide / WORKGROUP_2D), Math.ceil(blocksPerSide / WORKGROUP_2D), 1);
            if (clock) pass.end();
          }
          whole?.end();
          clock?.resolve(encoder);
          if (clock && sent) this.timing.push({ clock, sent, runs: passes });
          if (another && wall && sent && mark) {
            encoder = another();
            const to = wall.mark();
            this.walled.push({ sent, from: mark, to });
            mark = to;
          }
          from += slots;
        }
        composeDispatches = chunks.length * passes;
        if (exact && this.pendingExact) {
          this.pendingExact.nextTile = firstTile + tileBatch;
          this.pendingExact.dispatches++;
        }
      }

      if (from) encoder.copyBufferToBuffer(from, 0, before!, 0, before!.size);
      const passes = [showsHits && 'newHits', runResolve && 'resolve'] as const;
      const pulls = runResolve && !exact && hasSurfaceHits && (round === 0 || hitsNew || !!renew?.length);
      if (showsHits || runResolve) {
        const resolveStride = exact || fills === 1 ? 1 : Math.max(LEAST_REACH_PX, fills), leftAt = raysLeftAt(geom.tileCount);
        const uniformOf = (rowStart: number, rowCount: number) => resolveUniformWords(geom.width, geom.height, resolveStride, hasSurfaceHits, rowStart, rowCount, leftAt, { pxInfoOffset: geom.binLayout.pxInfoOffset, ptSlotsOffset: geom.binLayout.ptSlotsOffset, focalPx: geom.focalPx }, geom.binLayout.metaWords, Number(hasSurfaceHits) + 2 * Number(hitsNew), this.stats.referenceWm2Sr / (NEUTRAL_FILM.grey * gain), this.sea, this.rim, pulls ? geom.binLayout.metaWords + TAIL_WORDS : 0);
        const pieces = pullPieces(geom.width, geom.height), scratch = this.scratchFor(rowChunks.length + PULL_LEVELS + pieces.length);
        for (let level = 0; level < PULL_LEVELS; level++) scratch.set(uniformOf(level, 1), (rowChunks.length + level) * strideWords);
        pieces.forEach(({ rowStart, rowCount }, i) => scratch.set(uniformOf(rowStart, rowCount), (rowChunks.length + PULL_LEVELS + i) * strideWords));
        for (let i = 0; i < rowChunks.length; i++) {
          const chunk = rowChunks[i]!;
          scratch.set(uniformOf(chunk.rowStart, chunk.rowCount), i * strideWords);
        }
        this.device.queue.writeBuffer(this.resolveUniform!, 0, scratch);
        if (runResolve) {
          this.device.queue.writeBuffer(this.tileMetaBuf!, 4 * leftAt, new Uint32Array(3));
          this.device.queue.writeBuffer(this.tileMetaBuf!, 4 * geom.binLayout.metaWords, new Uint32Array(TAIL_WORDS));
        }
      }
      for (const name of passes) {
        if (!name) continue;
        if (name === 'newHits') this.newHitsGroup ??= groupOf(this.device, this.pipes.layouts.newHits, [
          this.resolveUniform!, this.sparseBuf!, this.surfaceHitsBuf!, this.historyBuf!, this.radianceBuf!, this.tileMetaBuf!, this.tileDataBuf!, this.beforeBuf!, this.buffers.volumes!,
        ], UNIFORM_ALIGN_BYTES);
        if (name === 'resolve' && pulls) {
          const sizes = pullSizes(geom.width, geom.height), from = encoder.beginComputePass({ label: 'Lay light from afar' });
          const send = (pipe: 'pullTiles' | 'pullUp' | 'pushDown', slot: number, across: number, down: number) => {
            from.setPipeline(this.pipes[pipe]);
            from.setBindGroup(0, this.resolveGroup!, [(rowChunks.length + slot) * UNIFORM_ALIGN_BYTES]);
            from.dispatchWorkgroups(Math.ceil(across / WORKGROUP_2D), Math.ceil(down / WORKGROUP_2D), 1);
          };
          const level = (pipe: 'pullUp' | 'pushDown', at: number) => send(pipe, at, sizes[at]![0]!, sizes[at]![1]!);
          pullPieces(geom.width, geom.height).forEach(({ rowCount }, i) => send('pullTiles', PULL_LEVELS + i, sizes[0]![0]!, rowCount));
          for (let at = 1; at < PULL_LEVELS; at++) level('pullUp', at);
          for (let at = PULL_LEVELS - 1; at > 0; at--) level('pushDown', at);
          from.end();
        }
        const pass = encoder.beginComputePass({ label: name === 'resolve' ? 'Resolve light radiance' : 'Show new hits' });
        pass.setPipeline(this.pipes[name]);
        for (let i = 0; i < rowChunks.length; i++) {
          pass.setBindGroup(0, name === 'resolve' ? this.resolveGroup! : this.newHitsGroup!, [i * UNIFORM_ALIGN_BYTES]);
          pass.dispatchWorkgroups(gx, Math.ceil(rowChunks[i]!.rowCount / WORKGROUP_2D), 1);
        }
        pass.end();
      }
      if (showsHits || runResolve) {
        if (!hasSurfaceHits) this.means.forget();
        else {
          if (!runReproject && !renew) {
            const scratch = this.scratchFor(rowChunks.length), still = [0, 0, 0] as const;
            rowChunks.forEach(({ rowStart, rowCount }, i) => scratch.set(reprojectUniformWords(geom.width, geom.height, false, false, geom.focalPx, geom.focalPx, 0, true, still, still, still, still, rowStart, rowCount, [], 0, useSurfaceMotion), i * strideWords));
            this.device.queue.writeBuffer(this.reprojectUniform!, 0, scratch);
          }
          // source: OURS, what the looks met on other solids stands before the light as it was; where its places are renewed they begin again once the rays have come
          const looksAnew = this.looksOld && runResolve && this.covered;
          if (looksAnew) this.looksOld = false;
          this.means.encode(encoder, { width: geom.width, height: geom.height, picture: this.radianceBuf!, hits: this.surfaceHitsBuf!, meter: this.meterBuf!, reproject: this.reprojectUniform! },
            { anew: runReproject && !this.gpuSurfaceHitsWritten || looksAnew, stands: this.standsStill, round, whitePerRef: 1 / (NEUTRAL_FILM.grey * gain), further: this.gpuSurfaceHitsWritten && !matter.hasSurfaceHits });
        }
        this.stats.lightLooks = this.means.looks.count;
        this.stats.lightLooksOwed = Number(this.means.looks.early);
      }
    }, fault);
    if (!ran.ok) return ran;
    if (hasSurfaceHits && (runReproject || showsHits || runResolve)) this.carriedMoment = this.hitsMoment;
    this.watch?.encode(encoder, { rays: this.sparseBuf!, history: this.historyBuf!, finished: this.radianceBuf!, hits: this.surfaceHitsBuf, widthPx: geom.width, heightPx: geom.height });
    this.stats.lightBinDispatches = binDispatches;
    this.stats.lightComposeDispatches = composeDispatches;
    if (!finishes && !showsHits) return succeeded(undefined);

    const radianceBuf = this.radianceBuf!;
    const exposeGroup = this.exposeGroup!;
    const exposure: Exposure = { gain, meter: DEFAULT_METER };
    const film = NEUTRAL_FILM;

    let screenTarget: GpuScreenTarget | undefined;
    const radianceTarget: GpuRadianceTarget = {
      width: geom.width,
      height: geom.height,
      bands,
      channels,
      buffer: radianceBuf,
      bytes: geom.width * geom.height * RADIANCE_PIXEL_BYTES,
      focalPx: geom.focalPx,
      matter,
      viewKey: sceneKey,
      swept: exact || !this.liveBlank && (this.sweptOnce || this.liveSettled),
      solid: hasOpaque || spaces.length > 0,
    };
    const { chain } = this;
    if (chain && mode === 'light' && chain.takes(radianceTarget)) {
      const step: GpuCameraStep = { encoder, exposure, film, mode, meter: this.meterBuf! };
      const held = chain.holds(radianceTarget, step), plain = held && !this.shownReady;
      const metered = attempt(() => this.runDefaultCamera(encoder, geom, mode, exposure, film, exposeGroup, channels, plain), fault);
      if (!metered.ok) return metered;
      if (plain) screenTarget = metered.value;
      else if (!held) {
        const chained = chain.run(radianceTarget, step);
        if (!chained.ok) return failed(fault(JSON.stringify(chained.error)));
        screenTarget = chained.value;
      }
    } else {
      const exposed = attempt(() => this.runDefaultCamera(encoder, geom, mode, exposure, film, exposeGroup, channels), fault);
      if (!exposed.ok) return exposed;
      screenTarget = exposed.value;
    }

    return attempt(() => {
      if (screenTarget && (screenTarget.buffer !== this.presentedBuf || !this.presentGroup)) {
        this.presentedBuf = screenTarget.buffer;
        this.presentGroup = this.presents(screenTarget.buffer);
      }
      if (!finishes) return;
      if (screenTarget && !this.mapping && this.readbackBuf) {
        encoder.copyBufferToBuffer(screenTarget.meter, 256 * 4, this.readbackBuf, 0, 16);
        encoder.copyBufferToBuffer(this.tileMetaBuf!, 16 * geom.tileCount, this.readbackBuf, 16, 4 * BIN_TOTAL_WORDS);
        encoder.copyBufferToBuffer(this.tileMetaBuf!, 4 * geom.binLayout.metaWords, this.readbackBuf, 16 + 4 * BIN_TOTAL_WORDS, 4 * TAIL_WORDS);
        this.binnedWide = geom.width;
        this.binned = geom.binLayout;
        this.copiedStats = true;
      }
      if (runResolve) {
        this.hasHistory = true;
        this.lastSnap = currSnap;
        this.framesOfLight = frames;
        this.historyEye = this.hitsEye;
      }
      this.stats.lightPixels = geom.width * geom.height;
      this.stats.lightTiles = geom.tileCount;
      this.stats.lightPasses = reexposeOnly ? 1 : (exact ? (this.pendingExact?.dispatches ?? 1) : 1);
      const job = this.pendingExact;
      if (exact && job && job.round + 1 < job.rounds) {
        job.round++;
        job.nextTile = 0;
      } else if (exact) {
        this.completedExact = { geom, matter, bands, channels, sceneKey };
        this.pendingExact = undefined;
      }
      if (!screenTarget) return;
      this.passFromMs = from && before === this.beforeBuf ? profileMs() : -Infinity;
      this.shownKey = key;
      this.shownWidth = geom.width;
      this.shownHeight = geom.height;
      this.shownReady = true;
    }, fault);
  }

  private tookMs(ms: number): void {
    this.stats.lightRayMs += ms;
    this.stats.lightLongestMs = Math.max(this.stats.lightLongestMs, ms);
  }

  submitted(): void {
    this.measures.submitted();
    this.lists?.submitted();
    const { timing } = this;
    this.timing = [];
    const { wall, walled } = this;
    this.walled = [];
    wall?.worked(this.beganMs, profileMs());
    for (const { sent, from, to } of walled) heard(wall!.between(from, to).then(ms => {
      if (ms === undefined || this.destroyed) return;
      this.tookMs(ms);
      this.batch.told(sent, [ms]);
    }), 'The time of a batch of rays was lost');
    for (const one of timing) one.clock.measure(0, () => { if (this.destroyed) return; this.tookMs(one.clock.eachMs.reduce((sum, one) => sum + one, 0)); this.batch.told(one.sent, one.sent.passes.map((_, k) => one.clock.eachMs.slice(k * one.runs, (k + 1) * one.runs).reduce((sum, one) => sum + one, 0))); });
    if (!this.copiedStats || this.mapping || !this.readbackBuf || this.destroyed) return;
    this.copiedStats = false;
    this.mapping = true;
    const buf = this.readbackBuf, layout = this.binned!, wide = this.binnedWide;
    heard(buf.mapAsync(GPUMapMode.READ).then(() => {
      if (this.destroyed) return;
      const range = buf.getMappedRange();
      const words = new Uint32Array(range);
      const floats = new Float32Array(range);
      this.stats.raySamples = words[1]!;
      this.stats.maxRaySamples = words[2]!;
      this.stats.referenceWm2Sr = floats[3]!;
      const at = 4 + BIN_TOTAL_WORDS, place = words[at + 1]! - 1, bad = words[at]!;
      const cutPlace = words[at + CUT_PIXEL_AT]! - 1, cutAt = cutPlace >= 0 ? { x: cutPlace % wide, y: Math.floor(cutPlace / wide) } : undefined;
      const lost: LightLost = { ...lightLost(words.subarray(4), layout), cutAt, ...bad && { unsound: this.unsoundAt(bad, place % wide, Math.floor(place / wide), Math.ceil(wide / VT_INTERIOR)) } };
      Object.assign(this.stats, missedLight(words.subarray(at)));
      this.stats.lightEntries = words[4]! - 4 * layout.tileCount;
      this.stats.lightEntriesLost = lost.entries;
      this.stats.lightPointsLost = lost.points;
      this.stats.lightRaysCut = lost.cutRays;
      this.stats.lightRaysByMean = words[at + MEAN_RAYS_AT]!;
      this.stats.lightRaysFull = lost.fullRays;
      this.stats.lightRaysUnsound = words[11]!;
      [this.stats.lightOpenRays, this.stats.lightOpenSteps, this.stats.lightSolidRays, this.stats.lightSolidSteps, this.stats.lightStepsBehind] = [2, 3, 4, 5, 6].map(i => words[at + i]!) as [number, number, number, number, number];
      if (lost.entries !== this.lost.entries || lost.points !== this.lost.points || lost.cutRays !== this.lost.cutRays || cutAt?.x !== this.lost.cutAt?.x || cutAt?.y !== this.lost.cutAt?.y || lost.fullRays !== this.lost.fullRays || lost.unsound?.pixels !== this.lost.unsound?.pixels) { this.lost = lost; this.wakeNow(); }
      buf.unmap();
    }).finally(() => {
      this.mapping = false;
    }), 'Could not read light ray statistics');
  }

  private unsoundAt(pixels: number, x: number, y: number, tilesX: number): LightLost['unsound'] {
    const { unsound } = this.lost;
    if (unsound?.x === x && unsound.y === y) return { ...unsound, pixels };
    return { pixels, x, y, asked: this.asked.of(x, y, Math.floor(y / VT_INTERIOR) * tilesX + Math.floor(x / VT_INTERIOR)) };
  }

  draw(pass: GPURenderPassEncoder): boolean {
    if (!this.shownReady || !this.presentGroup) return false;
    this.device.queue.writeBuffer(this.passedUniform!, 0, Float32Array.of(this.passed, 0, 0, 0));
    pass.setPipeline(this.pipes.present);
    pass.setBindGroup(0, this.presentGroup);
    pass.draw(3);
    return true;
  }

  destroy(): void {
    this.destroyed = true;
    for (const clock of this.clocks) clock.destroy();
    this.lists?.destroy();
    this.binUniform?.destroy();
    this.reprojectUniform?.destroy();
    this.composeUniform?.destroy();
    this.resolveUniform?.destroy();
    this.exposeUniform?.destroy();
    this.viewsBuf?.destroy();
    this.projBuf?.destroy();
    this.tileMetaBuf?.destroy();
    this.tileDataBuf?.destroy();
    this.ptAccumBuf?.destroy();
    this.spacesBuf?.destroy();
    this.surfaceHitsBuf?.destroy();
    this.sparseBuf?.destroy();
    this.historyBuf?.destroy();
    this.radianceBuf?.destroy();
    this.meterBuf?.destroy();
    this.readbackBuf?.destroy();
    this.screenBuf?.destroy();
    this.beforeBuf?.destroy();
    this.passedUniform?.destroy();
    this.buffers.destroy();
    this.measures.destroy();
    this.means.destroy();
    this.fills.destroy();
    this.sky.destroy();
    this.sheets.destroy();
    this.pendingExact = this.scheduled = this.completedExact = undefined;
    this.shownReady = false;
  }
}

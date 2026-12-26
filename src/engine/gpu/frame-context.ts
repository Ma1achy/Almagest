import type { TelescopePass } from './telescope';
import type { LookPass } from './look';
import type { DustVolume } from '../volume/dust-volume';
import type { ItemHost } from '../surface/host';
import type { BodyPass } from '../body/pass';
import type { SubmitCut } from './submit-budget';
import type { PassGuard } from './faults';
import type { TimedContext } from './pass-graph';

/** GPU objects the passes bind, resolved by the renderer just before each execution. */
export interface FrameBindings {
  lodPipe: GPUComputePipeline;
  lodPassBgs: (GPUBindGroup | null)[];
  clearTilesPipe: GPUComputePipeline;
  clearBg: GPUBindGroup;
  cullCountPipe: GPUComputePipeline;
  cullBg: GPUBindGroup;
  dustVolume: DustVolume;
  body: BodyPass;
  items: ItemHost;
  prefixTilesPipe: GPUComputePipeline;
  prefixBg: GPUBindGroup;
  scatterTilesPipe: GPUComputePipeline;
  scatterBg: GPUBindGroup;
  shortSortPipe: GPUComputePipeline;
  shortSortBg: GPUBindGroup;
  sortTilesPipe: GPUComputePipeline;
  sortBg: GPUBindGroup;
  rasterTilesPipe: GPUComputePipeline;
  rasterBg: GPUBindGroup[];
  spillPipe: GPUComputePipeline;
  spillBg: GPUBindGroup;
  spillDispatch: GPUBuffer;
  autoExpHistPipe: GPUComputePipeline;
  autoExpHistBg: GPUBindGroup;
  autoExpAdaptPipe: GPUComputePipeline;
  autoExpAdaptBg: GPUBindGroup;
  cells?: {
    expose: GPUComputePipeline;
    write: GPUBindGroup;
    display: GPURenderPipeline;
    read: GPUBindGroup;
    x: number;
    y: number;
    phases: number;
  };
  look?: LookPass;
  displayBundle?: GPURenderBundle;
  skyDisplayPipe: GPURenderPipeline;
  skyDisplayBg: GPUBindGroup;
  opticsPipe: GPURenderPipeline;
  opticsBg: GPUBindGroup;
  sceneTilesPipe: GPUComputePipeline;
  sceneTilesBg: GPUBindGroup;
  skyCellsPipe: GPUComputePipeline;
  skyCellsBg: GPUBindGroup;
  fieldKnotsPipe: GPUComputePipeline;
  fieldKnotsBg: GPUBindGroup;
  fieldTestsPipe: GPUComputePipeline;
  fieldTestsBg: GPUBindGroup;
  skyLinearPipe: GPURenderPipeline;
  skyLinearBg: GPUBindGroup;
  fgEmissionBuf: GPUBuffer;
  brightExtractArgs?: {
    obsBuf: GPUBuffer;
    projPrimsBuf: GPUBuffer;
    tileBoundsBuf: GPUBuffer;
    autoExpStateBuf: GPUBuffer;
    layerViews: [GPUTextureView, GPUTextureView];
  };
}

/** One LOD spawn dispatch: a run of tasks at one child level, with its uniform slot. */
export interface LodDispatch {
  passSlot: number;
  workgroups: number;
}

/** Per-execution inputs. The renderer keeps one and refreshes it each frame. */
export interface FrameContext extends TimedContext {
  b: FrameBindings;
  timestampWrites: (slot: number, enabled: boolean) => GPUComputePassTimestampWrites | undefined;
  renderTimestampWrites: (
    slot: number,
    enabled: boolean,
  ) => GPURenderPassTimestampWrites | undefined;
  tsOn: boolean;

  lodDispatches: readonly LodDispatch[];

  activeSlots: number;
  cullSlots?: number;
  scatterSlots?: number;
  reuseTiles?: boolean;
  reuseFields?: boolean;
  reuseLayer?: boolean;
  reuseFront?: boolean;
  marched?: boolean;
  deposited?: boolean;
  tilesX: number;
  tilesY: number;
  numTiles: number;
  halfW: number;
  halfH: number;
  width: number;
  height: number;

  tileField?: boolean;
  runAutoExposure: boolean;

  telescope?: TelescopePass;
  filterLayer?: number;
  filterRaster?: GPUBuffer;
  /** Canvas view for `displayGraph`. Asked for by the last pass only: a frame given up before it leaves the canvas as it was. */
  displayTarget: (() => GPUTextureView) | null;
  /** rgba32float target and its mappable copy for `linearGraph`. */
  linearTarget: GPUTexture | null;
  linearReadback: { buffer: GPUBuffer; bytesPerRow: number } | null;
  /** Mappable copy of the raw emission buffer for `fixtureGraph`. */
  fixtureReadback: { buffer: GPUBuffer; bytes: number } | null;
  /** Submit the commands encoded so far and continue in a new encoder (engine/gpu/submit-budget.ts). */
  cut?: SubmitCut;
  /** Submits what is encoded so far while the frame's passes each go alone. */
  between?: () => void;
  /** The same inside a pass that can be long. Also where the passes go alone for another reason: that does not cut a pass. */
  within?: () => void;
  /** The caller encodes the remaining march groups itself, waiting between submits. */
  deferDust?: boolean;
  /** Only the display's frames leave passes out; a readback fails as a whole. */
  guard?: PassGuard;
}

export function createFrameContext(
  b: FrameBindings,
  timestampWrites: FrameContext['timestampWrites'],
  renderTimestampWrites: FrameContext['renderTimestampWrites'],
): FrameContext {
  return {
    b,
    timestampWrites,
    renderTimestampWrites,
    tsOn: false,
    lodDispatches: [],
    activeSlots: 0,
    tilesX: 0,
    tilesY: 0,
    numTiles: 0,
    halfW: 0,
    halfH: 0,
    width: 0,
    height: 0,
    runAutoExposure: false,
    displayTarget: null,
    linearTarget: null,
    linearReadback: null,
    fixtureReadback: null,
  };
}

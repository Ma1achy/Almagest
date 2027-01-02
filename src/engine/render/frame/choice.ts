import type { Result } from '../../../core/result';
import type { Place, RecordFault } from '../../../universe/interface';
import type { DarkTime } from '../../../universe/time/limit-words';
import type { Moment } from '../../../universe/time/clock';
import type { StarSystem } from '../../../universe/systems/record';
import type { WebDraw } from '../level/web';
import type { FrameReading } from '../level/world';
import type { CameraState } from '../camera/flight/state';
import type { FlightFrames } from '../../../core/physics/frames/flight';
import type { Frame } from '../../../core/physics/frames/coordinates';
import type { CameraStarfieldStats } from '../../../makers/cosmos/galaxy/subsystems/stars/camera-starfield';
import type { GalaxyStructureContext } from '../../../makers/cosmos/galaxy/subsystems/galaxy-field';
import type { DebugOverlayConfig, ProceduralGalaxyParams } from '../../../makers/cosmos/galaxy/types';
import type { BodyScene } from '../../simulate/worlds/scene';
import type { VolumeNews } from '../picture/volume-shelf';
import type { FlatEdits } from '../debug-picture/rows/upload.gpu';
import type { FlatSpace } from '../debug-picture/scene';
import type { SolidEdit } from '../things/scene';
import type { Cell } from '../../run/things/kind';
import type { Passing } from '../../run/level/passing';
import type { Item } from '../../../makers/shared/records/things';
import type { AskedJob } from '../../run/jobs/queue';
import type { Chosen } from '../../run/things';
import type { TreePicture } from '../volume/scene/look';
import type { Span } from '../../run/profile/span-log.dev';
import type { WebLightUpdate } from '../picture/contract';
import type { StructurePiece } from './structure-pieces';
import type { RowWait } from '../debug-picture/rows/places';

export interface ChangeMark {
  frame: string;
  position: [number, number, number];
  scope: 'galaxy' | 'star' | 'body' | 'ground' | 'thing';
}
export interface CauseStep { stage: string; value: string; from: readonly string[] }
export interface CauseChain { bodyId: string; bodyName: string; kind: string; latDeg: number; lonDeg: number; depthBar?: number; steps: readonly CauseStep[] }

export interface FlatItems {
  override: Chosen | null;
  entries: { cell: Cell; kind: string; item: Item<unknown, unknown> }[];
}
// source: two answers of 10 ms under a turn of 290 degrees a second, in a view 60 degrees high
export const TURN_ROOM = 1 / 8;
export interface EyeThen {   inS: number; coarse?: true; camera: CameraState; frames: FlightFrames; bodies?: BodyScene | null }
export interface GalaxyAxes { frame: Frame; params: ProceduralGalaxyParams }
export interface HeldPart { readonly tile?: string; readonly place?: string; readonly body?: string }
export type Inquiry = { readonly of: 'pixel'; readonly at: readonly [number, number] } | { readonly of: 'survey' } | { readonly of: 'held'; readonly parts: readonly HeldPart[]; readonly name?: string } | { readonly of: 'late'; readonly brief?: true; readonly restart?: true; readonly spans?: true } | { readonly of: 'asks' } | { readonly of: 'what'; readonly at?: readonly [number, number]; readonly name?: string }
  | { readonly of: 'galaxy'; readonly at?: readonly [number, number] }
  | { readonly of: 'galaxy-address'; readonly address: string }
  | { readonly of: 'nebula'; readonly address: string; readonly galaxy: string; readonly moment: Moment }
  | { readonly of: 'galaxy-near'; readonly start: string; readonly fromMpc: readonly [number, number, number] };

// source: session/inquiry/index.ts, what is told from the state of the worker and needs no frame made anew
export const ASKED_ALONE: ReadonlySet<Inquiry['of']> = new Set(['late', 'galaxy-address', 'galaxy-near', 'nebula', 'asks']);
export interface HeldQuestion { readonly question: Inquiry; readonly inquiryId: number }

export interface BareRequest {
  litStars?: boolean;
  picture?: boolean;
  pictureBands?: import('../../../core/physics/light/emission/bands').Bands;
  volumeBytes?: number;
  inquire?: Inquiry;
  inquiryId?: number;
  profile?: boolean;
    address: string;
  time: Moment;
    wake?: boolean;
    measure?: boolean;
    look?: boolean;
  viewChanged: boolean;
  rowsSeen?: number;
  volumesWanted?: readonly string[];
  nowS?: number;
  passing?: Passing;
  frameMs?: number;
  othersBytes?: number;
  freeRowsBytes?: number;
  // source: memory/scatter.gpu.ts, what the chip takes in without holding up the picture, by its own clock
  takesBytes?: number;
  afresh?: boolean;
  camera: CameraState;
    room?: number;
  frames: FlightFrames;
    ahead?: readonly EyeThen[];
  debug: DebugOverlayConfig;
    seed?: number;
  systemRecords?: ReadonlyMap<string, StarSystem>;
  bodies?: BodyScene | null;
  items?: FlatItems;
  changeMarks?: readonly ChangeMark[];
  depthBar?: number;
  cause?: CauseChain;
}
export type GalaxyTime = Result<GalaxyAxes & { epoch: number }, RecordFault>;

export interface JobQueueCounts {
  readonly waiting: number;
  readonly running: number;
  readonly requested: number;
  readonly made: number;
  readonly failed: number;
  readonly memoryBytes?: number;
}
export interface BareAnswer {
  galaxyTime?: GalaxyTime;
  epoch?: number;
  timeFault?: DarkTime;
  told?: unknown;
  inquiryId?: number;
    coarse: boolean;
  reading: FrameReading;
  memory?: Record<string, number>;
  spans?: Span[];
    queue?: unknown;
    jobs?: JobQueueCounts;
  asked?: readonly AskedJob[];
  spaces: FlatSpace[];
  edits: (FlatEdits | undefined)[];
  rowsBytes?: number;
  rowsHeld?: RowWait;
  volumes?: VolumeNews;
  solids?: SolidEdit;
  stars?: CameraStarfieldStats;
  tree?: TreePicture & { rootLevel: number };
  structure?: GalaxyStructureContext;
  base?: Float32Array;
  dynamic?: Float32Array;
  visited: number;
  galaxies: number;
  standsFor?: number;
  web?: WebDraw;
  webLight?: WebLightUpdate | null;
  catalogue?: Map<number, { level: string; address: string }>;
  patches: number;
    groundLevels?: Record<number, number>;
  things: number;
  late: number;
  coming: number;
  error: string;
  workerMs: number;
}
export interface Opening {
  address: string;
  params: ProceduralGalaxyParams;
  frames: FlightFrames;
  catalogueMs: { record: number };
}
export interface WebOpening {
  centre: Place;
  frames: FlightFrames;
}
export type BareMessage = BareAnswer | { structurePiece: StructurePiece } | { refused: string } | { opened: Opening } | { webOpened: WebOpening } | { openingFault: string } | { inquiryId: number; told: unknown } | { aside: number; told: unknown } | { wake: true; news?: unknown; behind?: boolean };
export interface BareParts {
  skyWriter?: import('../picture/sky-work.gpu').OpenSkyWriter;
  pictures?: import('./guests').PictureParts; worker(): Worker; learn(news: unknown): void;
    buffers?(): Record<string, unknown> }

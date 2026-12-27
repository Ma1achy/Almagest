import type { Moment } from '../universe/clock';
import type { StarSystem } from '../universe/systems/record';
import type { WebDraw } from './level-web';
import type { FrameReading } from './world-level';
import type { CameraState, FlightFrames } from '../core/camera';
import type { Frame } from '../core/frames';
import type { CameraStarfieldStats } from '../makers/galaxy/subsystems/camera-starfield';
import type { GalaxyStructureContext } from '../makers/galaxy/subsystems/galaxy-field';
import type { DebugOverlayConfig, ProceduralGalaxyParams } from '../makers/galaxy/types';
import type { BodyScene } from './body/scene';
import type { FlatEdits } from './flat-rows';
import type { BitmapFont, FlatSpace } from './flat-scene';
import type { Cell, Item } from './kind';
import type { AskedJob } from './jobs';
import type { Chosen } from './things';
import type { TreePicture } from './volume/scene-look';
import type { Span } from './profile/span-log';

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
/** An eye that is expected soon, and the bodies as they stand then. */
export interface EyeThen { /** Seconds from now. */ inS: number; camera: CameraState; frames: FlightFrames; bodies?: BodyScene | null }
export interface GalaxyAxes { frame: Frame; params: ProceduralGalaxyParams }
export type Inquiry = { readonly of: 'late' } | { readonly of: 'what'; readonly at?: readonly [number, number]; readonly name?: string }
  | { readonly of: 'galaxy'; readonly at?: readonly [number, number] };

/** One frame asked for. What did not change since the last one is left out. */
export interface BareRequest {
  inquire?: Inquiry;
  /** The galaxy whose axes the camera has. */ address: string;
  /** How often the old renderer's session made its galaxy anew; the answer says it back. */ epoch?: number;
  time: Moment;
  /** Something it waited for has come. */ wake?: boolean;
  /** Count what is held, and say every choice. */ measure?: boolean;
  /** Make this frame anew and say how: a look at it. */ look?: boolean;
  viewChanged: boolean;
  nowS?: number;
  font?: BitmapFont;
  camera: CameraState;
  /** Share of the picture that is chosen beyond each of its edges: the eye turns on before the answer comes. */ room?: number;
  frames: FlightFrames;
  /** Where the eye will be, the nearest time first: what is lacking there is made while nothing is lacking here. The same list while it says the same. */ ahead?: readonly EyeThen[];
  debug: DebugOverlayConfig;
  /** Of the universe; the fields of the register are sampled from it. */ seed?: number;
  systemRecords?: ReadonlyMap<string, StarSystem>;
  bodies?: BodyScene | null;
  items?: FlatItems;
  changeMarks?: readonly ChangeMark[];
  depthBar?: number;
  cause?: CauseChain;
}
export interface BareAnswer {
  told?: unknown;
  epoch?: number;
  /** Marks alone: the same frame comes again with its stars. */ coarse: boolean;
  reading: FrameReading;
  memory?: Record<string, number>;
  spans?: Span[];
  /** For a look: the worker's queue of jobs, where it has one. */ queue?: unknown;
  asked?: readonly AskedJob[];
  spaces: FlatSpace[];
  edits: (FlatEdits | undefined)[];
  stars?: CameraStarfieldStats;
  tree?: TreePicture & { rootLevel: number };
  structure?: GalaxyStructureContext;
  base?: Float32Array;
  dynamic?: Float32Array;
  visited: number;
  galaxies: number;
  standsFor?: number;
  web?: WebDraw;
  patches: number;
  /** Ground pages drawn, by level. */ groundLevels?: Record<number, number>;
  things: number;
  late: number;
  coming: number;
  error: string;
  workerMs: number;
}
/** A scene that the worker finds by itself, from an address alone. */
export interface Opening {
  address: string;
  params: ProceduralGalaxyParams;
  frames: FlightFrames;
  catalogueMs: { record: number };
}
export type BareMessage = BareAnswer | { opened: Opening } | { wake: true; news?: unknown; behind?: boolean };
/** What the bare picture is given from above the engine: its letters, its worker, and who keeps what the worker found. */
export interface BareParts { font: BitmapFont; worker(): Worker; learn(news: unknown): void;
  /** What they keep of it, for a count of bytes. */ buffers?(): Record<string, unknown> }

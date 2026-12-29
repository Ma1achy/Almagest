import type { CameraState, FlightFrames } from '../core/camera';
import type { CameraStarfieldStats } from '../makers/galaxy/subsystems/camera-starfield';
import type { GalaxyStructureContext } from '../makers/galaxy/subsystems/galaxy-field';
import type { DebugOverlayConfig, ProceduralGalaxyParams } from '../makers/galaxy/types';
import type { BodyScene } from './body/scene';
import type { FlatEdits } from './flat-rows';
import type { BitmapFont, FlatSpace } from './flat-scene';
import type { Cell, Item } from './kind';
import type { Chosen } from './things';
import type { TreePicture } from './volume/scene-look';

export interface FlatItems {
  override: Chosen | null;
  entries: { cell: Cell; kind: string; item: Item<unknown, unknown> }[];
}
export interface BareRequest {
  epoch: number;
  viewChanged: boolean;
  params?: ProceduralGalaxyParams;
  font?: BitmapFont;
  camera: CameraState;
  frames: FlightFrames;
  debug: DebugOverlayConfig;
  empty: boolean;
  catalogue?: Float64Array;
  publishCatalogue?: boolean;
  bodies?: BodyScene | null;
  items?: FlatItems;
}
export interface BareAnswer {
  spaces: FlatSpace[];
  edits: (FlatEdits | undefined)[];
  stars?: CameraStarfieldStats;
  tree?: TreePicture & { rootLevel: number };
  structure?: GalaxyStructureContext;
  base?: Float32Array;
  dynamic?: Float32Array;
  visited: number;
  galaxies: number;
  patches: number;
  things: number;
  late: number;
  error: string;
  workerMs: number;
}
export type BareMessage = BareAnswer | { wake: true; news?: unknown };
/** What the bare picture is given from above the engine: its letters, its worker, and who keeps what the worker found. */
export interface BareParts { font: BitmapFont; worker(): Worker; learn(news: unknown): void }

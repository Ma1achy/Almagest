import type { CameraState, FlightFrames } from '../core/camera/state';
import type { FramePosition, Vec3 } from '../core/camera/frames';
import type { Moment } from '../universe/time/clock';
import type { FlatScene, FlatSpace } from './debug-picture/scene';

export interface View {
  address: string;
  time: Moment;
  camera: CameraState;
  frames: FlightFrames;
}
export interface Eye extends View {
  at: FramePosition;
  sceneOffset: Vec3;
  focalPx: number;
}
export interface Cell { address: string }
export interface Extent { distanceM: number; radiusM: number; errorM: number }

export interface WorldLevel<T extends Cell, Parent extends Cell = Cell> {
  /** Its rows stand in the order it gives its items, so that rows which did not change are not sent again. Else the nearest comes first. */
  readonly steady?: true;
  here(cell: Parent, eye: Eye): Iterable<T>;
  size(item: T, eye: Eye): Extent;
  children(item: T, eye: Eye): readonly string[];
  flat(item: T, eye: Eye, scene: FlatScene, radiusPx: number, errorPx: number): void | readonly string[];
}

export interface World {
  roots: readonly string[];
  /** In the order in which their rows are made. */
  levels: Readonly<Record<string, WorldLevel<Cell>>>;
  /** Spaces that keep their numbers from frame to frame. */
  spaces?: readonly FlatSpace[];
}

export interface Limits { errorPx: number; budget: number }
export interface Choice extends Cell {
  level: string;
  distanceM: number;
  radiusPx: number;
  errorPx: number;
}

export interface FrameReading {
  eye: Eye;
  asked: number;
  choices: Choice[];
  /** How many were chosen, by level. */
  chosen: Record<string, number>;
  late: string[];
  coming: number;
  faults: string[];
  over: number;
  bytes: number;
  hostBytes: number;
  drawn: boolean;
  allocatedRowBytes: number;
  /** Asked for by a look: the rows of each kind after each item, in the order they were made. */ made?: { level: string; address: string; ends: number[] }[];
  ms: { clock: number; eye: number; ask: number; choose: number; make: number; place: number; draw: number; count: number };
}

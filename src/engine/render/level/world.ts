import type { SoilBatch } from '../frame/soil';
import type { GroundSamples } from '../matter/gives';
import type { CameraState } from '../camera/flight/state';
import type { FlightFrames } from '../../../core/physics/frames/flight';
import type { Frame, FramePosition, Vec3 } from '../../../core/physics/frames/coordinates';
import type { Moment } from '../../../universe/time/clock';
import type { FlatScene, FlatSpace } from '../debug-picture/scene';
import type { Seconds } from '../../../core/units';
import type { LevelPassing } from './passing';

export interface View {
  nowS?: Seconds;
  seed?: number;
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
export type Standing = 'ready' | 'coarse' | 'missing';
export interface Cell {
  address: string;
  readonly standIn?: true;
  standing?(): { is: Standing; frame: Frame; position: Vec3 };
  pictureKey?: string;
  passKey?: string;
  picturePage?(): GroundSamples | undefined;
}
export interface Extent { distanceM: number; radiusM: number; errorM: number }

export interface WorldLevel<T extends Cell, Parent extends Cell = Cell> {
  readonly steady?: true;
  readonly gathersStanding?: true;
  readonly passes?: LevelPassing;
  here(cell: Parent, eye: Eye): Iterable<T>;
  size(item: T, eye: Eye): Extent;
  attached?(item: T, eye: Eye): readonly string[];
  children(item: T, eye: Eye): readonly string[];
  flat(item: T, eye: Eye, scene: FlatScene, radiusPx: number, errorPx: number): void | readonly string[];
}

export interface World {
  roots: readonly string[];
  levels: Readonly<Record<string, WorldLevel<Cell>>>;
  spaces?: readonly FlatSpace[];
  without?: readonly string[];
}

export interface Limits { errorPx: number; budget: number }
export interface Choice extends Cell {
  level: string;
  distanceM: number;
  radiusPx: number;
  errorPx: number;
}

export interface FrameReading {
  selectionId?: number;
  eye: Eye;
  asked: number;
  choices: Choice[];
  chosen: Record<string, number>;
  late: string[];
  coming: number;
  faults: string[];
  leftOut?: number;
  over: number;
  bytes: number;
  hostBytes: number;
  drawn: boolean;
  allocatedRowBytes: number;
  soil?: { batches: SoilBatch[]; other: boolean };
  made?: { packed?: boolean; level: string; address: string; ends: number[]; page?: GroundSamples; pendingGround?: boolean }[];
  ms: { clock: number; eye: number; ask: number; choose: number; make: number; place: number; draw: number; count: number };
}

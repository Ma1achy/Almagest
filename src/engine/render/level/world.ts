import type { Raised } from '../camera/flight/over-ground';
import type { SoilBatch } from '../frame/soil';
import type { GroundSamples } from '../matter/gives';
import type { CameraState } from '../camera/flight/state';
import type { FlightFrames } from '../../../core/physics/frames/flight';
import type { Frame, FramePosition, Vec3 } from '../../../core/physics/frames/coordinates';
import type { Moment } from '../../../universe/time/clock';
import type { FlatScene, FlatSpace } from '../debug-picture/scene';
import type { Passing } from '../../run/level/passing';
import type { LevelPassing } from './passing';

export interface View {
  passing?: Passing;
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
  readonly bare?: number;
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
  keep?(chosen: readonly T[], eye: Eye): void;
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
  raised?: readonly Raised[];
  eye: Eye;
  asked: number;
  choices: Choice[];
  chosen: Record<string, number>;
  reached?: Record<string, number>;
  late: string[];
  coming: number;
  faults: string[];
  leftOut?: number;
  long?: { readonly what: string; readonly ms: number }[];
  feet?: readonly { readonly frame: string; readonly eye: Vec3; readonly heightM: number }[];
  opened?: { readonly eyeKm: Vec3; readonly heightM?: number; readonly fault?: string };
  over: number;
  bytes: number;
  hostBytes: number;
  drawn: boolean;
  allocatedRowBytes: number;
  isWhole?: boolean;
  soil?: { batches: SoilBatch[]; other: boolean };
  made?: { packed?: boolean; level: string; address: string; ends: number[]; page?: GroundSamples; pendingGround?: boolean; bare?: number }[];
  ms: { clock: number; eye: number; ask: number; choose: number; make: number; place: number; draw: number; count: number };
}

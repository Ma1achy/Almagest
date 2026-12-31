import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Quat, Vector3 } from '../../../core/physics/matter/types';

interface Round {
  periodS: number;
  phase: number;
}

export interface OrbitWay extends Round {
  way: 'orbit';
  a: number;
  e: number;
  near: Vector3;
  on: Vector3;
  keeps: 'world' | 'push' | 'stars';
}

export interface LandWay extends Round {
  way: 'land';
  knots: readonly Vector3[];
  at: readonly number[];
}

export type Way = OrbitWay | LandWay;

export interface SurfaceError {
  omittedM: number;
  forwardM: number;
  reverseM: number;
  lengthM: number;
  rmsM: number;
  projectedM: number;
  appearanceM: number;
  light: number;
  coverage: number;
}

export interface Region {
  at: Vector3;
  reachM: number;
  first: number;
  count: number;
  error: SurfaceError;
}

export interface PieceGroup {
  count: number;
  at: readonly [number, number, number];
  reachM: number;
  mesh?: number;
  postM?: number;
  /** Half of the box about `at` along the item's own axes, where the ball is much wider than what is in it. */
  half?: Vector3;
}

export interface Place {
  frame: string;
  offset: Vec3;
  turn: Quat;
  way?: Way;
}

export interface Item<R, P = never> {
  n: number;
  place: Place;
  data: R;
  whole?: boolean;
  pieces?: readonly P[];
  groups?: readonly PieceGroup[];
  size?: number;
}

export interface MadeParts {
  groups: PieceGroup[];
  pieces: object[];
  reachM: number;
}

export interface Made {
  parts?: MadeParts;
  index: Uint32Array<ArrayBuffer>;
  words: Uint32Array<ArrayBuffer>;
  corners?: number;
  error?: SurfaceError;
  regions?: Region[];
}

export interface LaidRecord {
  kind: string;
  line: string;
  body: string;
  offset: Vector3;
  turn: readonly [number, number, number, number];
  poolWords?: number;
  way?: OrbitWay;
  alone?: true;
  find?: { id: string; address: string };
}

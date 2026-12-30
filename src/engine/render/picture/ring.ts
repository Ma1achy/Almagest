import { cross, unit, type Vector3 } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';

export const RING_EDGE = 2048;
export const RING_MOONS = 4;

export interface RingStones { readonly power: number; readonly surge: number }
export interface RingRungs { readonly first: number; readonly each: number; readonly held: number }
export interface Moonlet { readonly centre: Vec3; readonly radius: number }

export interface RingSheet {
  readonly r0: number;
  readonly wide: number;
  readonly across: number;
  readonly radiusM: number;
  readonly tall: number;
  readonly haze: number;
  readonly dust: Vec3;
  readonly stonesScale: number;
  readonly stonesLaw: RingStones;
  readonly rungs: RingRungs;
  readonly looks: Float32Array;
  readonly means: Float32Array;
  readonly edge: Float32Array;
  readonly moons: readonly Moonlet[];
}

export interface RingPlace {
  readonly centreM: Vector3;
  readonly pole: Vector3;
  readonly sunDir: Vector3;
  readonly sunWidth: number;
  readonly irradianceWm2: Vec3;
}

export function ringAxes(pole: Vector3): [Vector3, Vector3] {
  const x = unit(cross(Math.abs(pole[0]) < .9 ? [1, 0, 0] : [0, 1, 0], pole));
  return [x, cross(pole, x)];
}

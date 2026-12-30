import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { FlatSpace } from '../../debug-picture/scene';

export interface SeenHole {
  readonly address: string;
  readonly atM: Vec3;
  readonly gravityRadiusM: number;
  readonly axis: Vec3;
  readonly rows: Float32Array<ArrayBuffer>;
  readonly hottestK: number;
  readonly reachRg: number;
}

export interface HoleSpace extends FlatSpace { holes?: SeenHole[] }

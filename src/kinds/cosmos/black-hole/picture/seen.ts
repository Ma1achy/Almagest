import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { FlatSpace } from '../../../../engine/render/debug-picture/scene';
import type { HoleDisc } from '../index';

export interface SeenHole {
  readonly address: string;
  readonly atM: Vec3;
  readonly gravityRadiusM: number;
  readonly axis: Vec3;
  readonly disc: HoleDisc;
  readonly moment: bigint;
}

export interface HoleSpace extends FlatSpace { holes?: SeenHole[] }

import type { Vector3 } from '../../../../core/physics/matter/types';

type Metres = number;
type UnitShare = number;
export interface UnderCrowns { open: UnitShare; highM: Metres }

export type Mist =
  | { is: 'fall'; at: Vector3; out: Vector3; half: number; high: number; flow: number; speed: number; pull: number; wind: readonly [number, number]; seed: number }
  | { is: 'puff'; at: Vector3; half: Vector3; loss: number; lumps: number; seed: number; under?: number }

  | { is: 'drop'; at: Vector3; out: Vector3; half: number; high: number; flow: number; speed: number; pull: number; lip: Vector3; nth: number; one: boolean; noise: number }

  | { is: 'layer'; at: Vector3; half: Vector3; loss: number; lumps: number; seed: number }

  | { is: 'deck'; at: Vector3; half: Vector3; loss: number; lumps: number; seed: number; cover: number; radiusM: number }

  | { is: 'even'; at: Vector3; half: Vector3; loss: number; g: number; under?: UnderCrowns }

  | { is: 'low'; at: Vector3; half: Vector3; loss: number; falls: number; under?: UnderCrowns };

// source: How far to each side of its lip a drop and its spray are looked for (makers/land/local-ground/rivers/src/water/waters.rs, falls: lo and hi).
export const aside = (m: { half: number; high: number }) => m.half + 3 + 0.3 * m.high, ahead = (m: { speed: number; high: number; pull: number }) => m.speed * Math.sqrt(2 * m.high / m.pull) + 4 + 0.55 * m.high;
// source: How far a fall drifts and spreads to each side by its foot, m (mist.wgsl `mist_fall`; alien-lands more.rs `span`).
export const spread = (m: Extract<Mist, { is: 'fall' }>) => 1.4 * m.half + 0.16 * m.high + Math.hypot(...m.wind) * 0.55 * 60 + 2;

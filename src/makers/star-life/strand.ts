import type { Vec3 } from './surface-noise';

// source: cloud/star-life arc.py strand discretization (520 samples, decimated by 3 to 174 control points).
export const PLACES = 520;
export const KEPT = 3;
export const POINTS = (PLACES - 1) / KEPT + 1;

export const WAY = Float64Array.from({ length: PLACES }, (_, i) => {
  const u = i === PLACES - 1 ? 1 : i / (PLACES - 1);
  return u < 0.5 ? 0.5 * (2 * u) ** 3 : 1 - 0.5 * (2 - 2 * u) ** 3;
});

export interface Strand {
  readonly W: Vec3[];
  readonly wide: Float64Array;
  readonly dens: Float64Array;
  readonly face: Vec3[];
  readonly push: Float64Array;
  readonly phase: Vec3;
  readonly own: number;
  readonly share: number;
}

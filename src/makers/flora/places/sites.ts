// source: cloud/living-places adea8756b living-ground/sites.ts
import { type Vector3, noise, sat, smooth } from '../growth/kit';
import type { Site, Spot } from './place';
type Metres = number;
type Celsius = number;
type UnitShare = number;
export interface GentleSiteOptions {
  T: Celsius;
  wet: UnitShare;
  relief?: Metres;
  cover: UnitShare;
  soil?: UnitShare;
  water?: Metres;
  tilt?: Vector3;
  open?: number;
  patch?: Metres;
}
export function gentle(seed: number, o: GentleSiteOptions): Site {
  const A = o.relief ?? 3;
  const f = (x: number, y: number) =>
    A * (noise(x / 85, y / 85, 0.5, seed)
      + 0.32 * noise(x / 24, y / 24, 1.5, seed + 1)
      + 0.05 * noise(x / 5, y / 5, 2.5, seed + 2))
    + 0.03 * noise(x / 0.9, y / 0.9, 4, seed + 3)
    + (o.tilt ? o.tilt[0] * x + o.tilt[1] * y : 0);
  const lp = o.patch ?? 150;
  return {
    seed,
    cover: o.cover,
    land: o.open === undefined ? undefined : (x, y) => smooth(
      o.open! - 0.10,
      o.open! + 0.14,
      noise(x / lp, y / lp, 3.3, seed + 9)
        + 0.4 * noise(x / lp * 3.1, y / lp * 3.1, 1.3, seed + 10)
        + 0.16 * noise(x / lp * 9, y / lp * 9, 1.3, seed + 11),
    ),
    water: o.water,
    at(x, y): Spot {
      const z = f(x, y), e = 0.4;
      const gx = (f(x + e, y) - f(x - e, y)) / (2 * e);
      const gy = (f(x, y + e) - f(x, y - e)) / (2 * e);
      const low = -(z - (o.tilt ? o.tilt[0] * x + o.tilt[1] * y : 0)) / A;
      const wet = o.water !== undefined && z < o.water + 0.6
        ? Math.max(sat(o.wet + 0.13 * low), 1 - 0.30 * sat((z - o.water) / 0.6))
        : sat(o.wet + 0.13 * low + 0.05 * noise(x / 9, y / 9, 6, seed));
      return { z, gx, gy, T: o.T, wet, soil: sat((o.soil ?? 0.8) + 0.25 * noise(x / 13, y / 13, 8, seed)) };
    },
  };
}

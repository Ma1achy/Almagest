/**
 * Made-up ground where things grow, by living-ground/sites.ts and terrain/forest.ts (cloud/plant-kinds), its numbers untouched: height, slope, warmth, wetness and soil at a
 * place, and where wood stands. Metres on the site's own axes, z up. tests/unit/kinds/living-places.test.ts holds it to what the old maker gave.
 */
import { hash4 } from '../../photometric/body/land/noise';
import { type V3, noise, sat, smooth } from '../kit';

export interface Spot { z: number; gx: number; gy: number; /** Year's mean, C. */ T: number; /** 0 dry .. 1 standing water */ wet: number; /** Depth of soil, 0 bare rock .. 1 deep. */ soil: number }
export interface Site { at(x: number, y: number): Spot; /** How much wood the climate can bear, 0..1. */ cover: number; /** Broad pattern of wood and open land, 0..1. */ land?: (x: number, y: number) => number; seed: number; /** Level of open water, if any. */ water?: number; /** Share of larger trees that stand dead. */ snags?: number }

/** Rolling ground. `wet`: mean wetness; hollows hold more. `open`: share of open land is about half at 0, less below. `patch`: size of woods, m. */
export function gentle(seed: number, o: { T: number; wet: number; relief?: number; cover: number; soil?: number; water?: number; tilt?: V3; open?: number; patch?: number }): Site {
  const A = o.relief ?? 3, lp = o.patch ?? 150, tilt = (x: number, y: number) => o.tilt ? o.tilt[0] * x + o.tilt[1] * y : 0;
  const f = (x: number, y: number) => A * (noise(x / 85, y / 85, 0.5, seed) + 0.32 * noise(x / 24, y / 24, 1.5, seed + 1) + 0.05 * noise(x / 5, y / 5, 2.5, seed + 2)) + 0.03 * noise(x / 0.9, y / 0.9, 4, seed + 3) + tilt(x, y);
  return {
    seed, cover: o.cover, water: o.water,
    land: o.open === undefined ? undefined : (x, y) => smooth(o.open! - 0.10, o.open! + 0.14, noise(x / lp, y / lp, 3.3, seed + 9) + 0.4 * noise(x / lp * 3.1, y / lp * 3.1, 1.3, seed + 10) + 0.16 * noise(x / lp * 9, y / lp * 9, 1.3, seed + 11)),
    at(x, y) {
      const z = f(x, y), e = 0.4, gx = (f(x + e, y) - f(x - e, y)) / (2 * e), gy = (f(x, y + e) - f(x, y - e)) / (2 * e), low = -(z - tilt(x, y)) / A;
      return { z, gx, gy, T: o.T, soil: sat((o.soil ?? 0.8) + 0.25 * noise(x / 13, y / 13, 8, seed)),
        wet: o.water !== undefined && z < o.water + 0.6 ? Math.max(sat(o.wet + 0.13 * low), 1 - 0.30 * sat((z - o.water) / 0.6)) : sat(o.wet + 0.13 * low + 0.05 * noise(x / 9, y / 9, 6, seed)) };
    },
  };
}

const CX = Float64Array.from({ length: 256 }, (_, i) => Math.cos(i / 256 * 2 * Math.PI) * 4.636), CY = Float64Array.from({ length: 256 }, (_, i) => Math.sin(i / 256 * 2 * Math.PI) * 4.636);
const h2 = (x: number, y: number, s: number) => { let h = (Math.imul(x, 0x8da6b343) + Math.imul(y, 0xd8163841) + Math.imul(s, 0x165667b1)) | 0; h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return (h ^ (h >>> 15)) & 255; };
/** Noise on a plane, unit variance (terrain/noise.ts). */
function flat(x: number, y: number, s: number): number {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10), p = h2(i, j, s), q = h2(i + 1, j, s), r = h2(i, j + 1, s), t = h2(i + 1, j + 1, s);
  const e = CX[p]! * a + CY[p]! * b, f = CX[q]! * (a - 1) + CY[q]! * b, g = CX[r]! * a + CY[r]! * (b - 1), h = CX[t]! * (a - 1) + CY[t]! * (b - 1);
  return (e + (f - e) * u) * (1 - v) + (g + (h - g) * u) * v;
}
/** How closely trees stand, with clearings of every size, thinner on steep and on dry ground. d: 0..1 of the map; fp: width of what looks, m. */
export function stand(d: number, x: number, y: number, slope: number, seed: number, fp: number): number {
  if (d <= 0.004) return 0;
  let v = 0;
  for (let l = 640, a = 0.42, k = 0; k < 6 && l > 2 * fp; k++, l *= 0.41, a *= 0.8) v += a * flat(x / l, y / l, seed + k);
  return sat(d * 1.12 + (0.52 * v) * (1 - Math.abs(2 * d - 1) * 0.55)) * smooth(1.9, 0.9, slope) * smooth(0, 0.12, d);
}
/** How closely trees would stand at a place of the site, 0 to 1. */
export const denseAt = (site: Site, x: number, y: number, p: Spot, dense = 1, fp = 1): number => stand(site.cover * (site.land?.(x, y) ?? 1) * dense * smooth(0.02, 0.2, p.soil) * (site.water !== undefined ? smooth(-0.35, 0.15, p.z - site.water) : 1), x, y, Math.hypot(p.gx, p.gy), site.seed + 40, fp);
export const u01 = (i: number, j: number, k: number, s: number) => hash4(i, j, k, s) / 4294967296, bell = (x: number) => Math.exp(-0.5 * x * x);

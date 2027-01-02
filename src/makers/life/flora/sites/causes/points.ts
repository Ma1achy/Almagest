import * as det from '../../../../../core/math/det';
import { Rand, hash4 } from '../../../../land/terrain/noise';
export function count(R: Rand, m: number): number { if (m <= 0) return 0; if (m > 40) return Math.max(0, Math.round(m + Math.sqrt(m) * gauss(R))); const L = det.exp(-m); let k = 0, p = R.u(); while (p > L) { k++; p *= R.u(); } return k; }
const normal = (a: number, b: number): number => Math.sqrt(-2 * det.log(1 - a)) * det.cos(6.2831853 * b);
export const gauss = (R: Rand): number => normal(R.u(), R.u());
export interface SitePoint { x: number; y: number;   id: number }
const cellRand = (i: number, j: number, k: number, seed: number): Rand => { const R = new Rand(hash4(i, j, k, seed)); R.u(); return R; };
type Metres = number;
type PerSquareMetre = number;
type UnitShare = number;
type Years = number;
export function* even(seed: number, k: number, perM2: PerSquareMetre, x0: Metres, y0: Metres, x1: Metres, y1: Metres): Generator<SitePoint> {
  const c = Math.max(1, Math.sqrt(3 / perM2));
  for (let j = Math.floor(y0 / c); j * c < y1; j++) for (let i = Math.floor(x0 / c); i * c < x1; i++) {
    const R = cellRand(i, j, k, seed), n = count(R, perM2 * c * c);
    for (let q = 0; q < n; q++) {
      const x = (i + R.u()) * c, y = (j + R.u()) * c, id = hash4(i, j, q * 131 + k, seed + 77);
      if (x >= x0 && x < x1 && y >= y0 && y < y1) yield { x, y, id };
    }
  }
}
export interface Wanted {
  box: readonly [Metres, Metres, Metres, Metres];
  most(x: Metres, y: Metres): UnitShare;
  away(x: Metres, y: Metres): Metres;
}
export const within = (box: Wanted['box']): Wanted => ({ box, most: () => 1, away: (x, y) => Math.max(box[0] - x, x - box[2], box[1] - y, y - box[3]) });
const NEAR = 3, OFTEN = 0.9888;
/** Offspring round parents (Thomas 1949; Neyman and Scott): `per` a square metre in the mean, about `kids` to a parent, within `s` metres with a long tail, since a few seeds go far. */
export function* clumps(seed: number, k: number, per: number, kids: number, s: number, x0: number, y0: number, x1: number, y1: number, wanted?: Wanted): Generator<SitePoint> {
  const clip = wanted?.box;
  const lam = per / kids, c = Math.max(3 * s, Math.sqrt(1.5 / lam)), m = Math.ceil(4.2 * s / c);
  // source: Rand.u() is a 32-bit fraction. The Box-Muller radius cannot exceed sqrt(2 * log(2^32)).
  const far = s * 1.4 * 2.2 * Math.sqrt(2 * det.log(det.whole(2, 32)));
  const left = Math.max(Math.floor(x0 / c) - m, clip ? Math.floor((clip[0] - far) / c) : -Infinity);
  const bottom = Math.max(Math.floor(y0 / c) - m, clip ? Math.floor((clip[1] - far) / c) : -Infinity);
  const left0 = Math.max(x0, clip?.[0] ?? -Infinity), bottom0 = Math.max(y0, clip?.[1] ?? -Infinity), right0 = Math.min(x1, clip?.[2] ?? Infinity), top0 = Math.min(y1, clip?.[3] ?? Infinity);
  const right = Math.min(x1 + m * c, clip ? clip[2] + far : Infinity);
  const top = Math.min(y1 + m * c, clip ? clip[3] + far : Infinity);
  for (let j = bottom; j * c < top; j++) for (let i = left; i * c < right; i++) { const R = cellRand(i, j, k, seed), n = count(R, lam * c * c); for (let q = 0; q < n; q++) { const px = (i + R.u()) * c, py = (j + R.u()) * c, e = count(R, kids * (0.25 + 1.5 * R.u())), wide = s * (0.6 + 0.8 * R.u());
      const most = wide * far / (1.4 * s); if (px + most < left0 || px - most >= right0 || py + most < bottom0 || py - most >= top0) { R.skip(5 * e); continue; }
      const away = wanted ? wanted.away(px, py) : -1;
      for (let z = 0; z < e; z++) { const t = R.u() < 0.1 ? 2.2 : 0.83, a = R.u(), b = R.u();
      const c = R.u(), d = R.u();
      if (wide * t * NEAR < away && a < OFTEN && c < OFTEN) continue;
      const x = px + wide * t * normal(a, b); if (!(x >= left0 && x < right0)) continue; const y = py + wide * t * normal(c, d);
      if (y >= bottom0 && y < top0 && (!wanted || wanted.most(x, y) > 0)) yield { x, y, id: hash4(i * 64 + q, j, z * 131 + k, seed + 77) }; } } }
}
export interface Gap {
  x: Metres;
  y: Metres;
  a: Metres;
  b: Metres;
  turn: number;
  age: Years;
  id: number;
}
// source: ESTIMATE, canopy gap area^-2 power law (25–1500 m^2)
export function* gaps(seed: number, share: number, x0: number, y0: number, x1: number, y1: number, wind = 0): Generator<Gap> {
  const lo = 25, hi = 1500, mean = det.log(hi / lo) / (1 / lo - 1 / hi), per = -det.log(1 - Math.min(0.6, share)) / mean; for (const p of even(seed, 9001, per, x0 - 40, y0 - 40, x1 + 40, y1 + 40)) { const u = (p.id & 65535) / 65536, A = 1 / (1 / lo - u * (1 / lo - 1 / hi)), e = 1.2 + 1.3 * ((p.id >>> 16 & 255) / 255), b = Math.sqrt(A / Math.PI / e); yield { x: p.x, y: p.y, a: b * e, b, turn: wind + 0.9 * ((p.id >>> 24) / 255 - 0.5), age: 45 * (p.id >>> 8 & 255) / 255, id: p.id }; }
}
export function inside(g: Gap, x: number, y: number): number { const c = det.cos(g.turn), s = det.sin(g.turn), u = ((x - g.x) * c + (y - g.y) * s) / g.a, v = ((y - g.y) * c - (x - g.x) * s) / g.b, w = det.atan2(v, u), r = 1 + 0.22 * det.sin(3 * w + (g.id & 63)) + 0.13 * det.sin(5 * w + (g.id >>> 6 & 63)); return 1 - det.hypot(u, v) / r; }


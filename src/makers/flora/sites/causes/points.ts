/** makers/made/old/living-places/points.ts, as it was, without its measures. */
// Points thrown by a seed, with no lattice in them: even chance, clumps round parents, gaps of many sizes. The same cell always gives the same points, so any view may ask for any square.
import { Rand, hash4 } from '../../../land/noise';
/** A Poisson count of mean m. */
export function count(R: Rand, m: number): number { if (m <= 0) return 0; if (m > 40) return Math.max(0, Math.round(m + Math.sqrt(m) * gauss(R))); const L = Math.exp(-m); let k = 0, p = R.u(); while (p > L) { k++; p *= R.u(); } return k; }
export const gauss = (R: Rand): number => Math.sqrt(-2 * Math.log(1 - R.u())) * Math.cos(6.2831853 * R.u());
export interface Pt { x: number; y: number; /** 32 fixed random bits of this point */ id: number }
const cellRand = (i: number, j: number, k: number, seed: number): Rand => { const R = new Rand(hash4(i, j, k, seed)); R.u(); return R; };
/** Even chance: `per` points a square metre. */
export function* even(seed: number, k: number, per: number, x0: number, y0: number, x1: number, y1: number): Generator<Pt> {
  const c = Math.max(1, Math.sqrt(3 / per)); for (let j = Math.floor(y0 / c); j * c < y1; j++) for (let i = Math.floor(x0 / c); i * c < x1; i++) { const R = cellRand(i, j, k, seed), n = count(R, per * c * c); for (let q = 0; q < n; q++) { const x = (i + R.u()) * c, y = (j + R.u()) * c, id = hash4(i, j, q * 131 + k, seed + 77); if (x >= x0 && x < x1 && y >= y0 && y < y1) yield { x, y, id }; } }
}
/** Offspring round parents (Thomas 1949; Neyman and Scott): `per` a square metre in the mean, about `kids` to a parent, within `s` metres with a long tail, since a few seeds go far. */
export function* clumps(seed: number, k: number, per: number, kids: number, s: number, x0: number, y0: number, x1: number, y1: number, clip?: readonly [number, number, number, number]): Generator<Pt> {
  const lam = per / kids, c = Math.max(3 * s, Math.sqrt(1.5 / lam)), m = Math.ceil(4.2 * s / c);
  // source: Rand.u() is a 32-bit fraction. The Box-Muller radius cannot exceed sqrt(2 * log(2^32)).
  const far = s * 1.4 * 2.2 * Math.sqrt(2 * Math.log(2 ** 32));
  const left = Math.max(Math.floor(x0 / c) - m, clip ? Math.floor((clip[0] - far) / c) : -Infinity);
  const bottom = Math.max(Math.floor(y0 / c) - m, clip ? Math.floor((clip[1] - far) / c) : -Infinity);
  const right = Math.min(x1 + m * c, clip ? clip[2] + far : Infinity);
  const top = Math.min(y1 + m * c, clip ? clip[3] + far : Infinity);
  for (let j = bottom; j * c < top; j++) for (let i = left; i * c < right; i++) { const R = cellRand(i, j, k, seed), n = count(R, lam * c * c); for (let q = 0; q < n; q++) { const px = (i + R.u()) * c, py = (j + R.u()) * c, e = count(R, kids * (0.25 + 1.5 * R.u())), wide = s * (0.6 + 0.8 * R.u()); for (let z = 0; z < e; z++) { const t = R.u() < 0.1 ? 2.2 : 0.83, x = px + wide * t * gauss(R), y = py + wide * t * gauss(R);
      if (x >= x0 && x < x1 && y >= y0 && y < y1 && (!clip || x >= clip[0] && y >= clip[1] && x < clip[2] && y < clip[3])) yield { x, y, id: hash4(i * 64 + q, j, z * 131 + k, seed + 77) }; } } }
}
export interface Gap { x: number; y: number; /** half axes, m */ a: number; b: number; turn: number; /** years since the tree fell */ age: number; id: number }
/** Holes in a canopy: how many of each area falls as area^-2 from 25 to 1500 m2 (power law with exponent near 2 for many forests; form SEARCH, exponent PRIOR), long along the fall, `share` of the ground in all. */
export function* gaps(seed: number, share: number, x0: number, y0: number, x1: number, y1: number, wind = 0): Generator<Gap> {
  const lo = 25, hi = 1500, mean = Math.log(hi / lo) / (1 / lo - 1 / hi), per = -Math.log(1 - Math.min(0.6, share)) / mean; for (const p of even(seed, 9001, per, x0 - 40, y0 - 40, x1 + 40, y1 + 40)) { const u = (p.id & 65535) / 65536, A = 1 / (1 / lo - u * (1 / lo - 1 / hi)), e = 1.2 + 1.3 * ((p.id >>> 16 & 255) / 255), b = Math.sqrt(A / Math.PI / e); yield { x: p.x, y: p.y, a: b * e, b, turn: wind + 0.9 * ((p.id >>> 24) / 255 - 0.5), age: 45 * (p.id >>> 8 & 255) / 255, id: p.id }; }
}
/** 1 at the middle of a gap, 0 at its ragged edge, below 0 outside. */
export function inside(g: Gap, x: number, y: number): number { const c = Math.cos(g.turn), s = Math.sin(g.turn), u = ((x - g.x) * c + (y - g.y) * s) / g.a, v = ((y - g.y) * c - (x - g.x) * s) / g.b, w = Math.atan2(v, u), r = 1 + 0.22 * Math.sin(3 * w + (g.id & 63)) + 0.13 * Math.sin(5 * w + (g.id >>> 6 & 63)); return 1 - Math.hypot(u, v) / r; }


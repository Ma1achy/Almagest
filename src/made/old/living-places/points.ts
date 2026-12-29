// @ts-nocheck
// The old makers' own text (cloud/buildings 18d744f11, photoreal/tools/objects/living-places/points.ts): only where it imports from is changed, and what it asked of files. Do not edit; ask it from outside.
// Points thrown by a seed, with no lattice in them: even chance, clumps round parents, gaps of many sizes. The same cell always gives the same points, so any view may ask for any square.
import { hash4, Rand } from '../living-ground/kit.ts';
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
export function* clumps(seed: number, k: number, per: number, kids: number, s: number, x0: number, y0: number, x1: number, y1: number): Generator<Pt> {
  const lam = per / kids, c = Math.max(3 * s, Math.sqrt(1.5 / lam)), m = Math.ceil(4.2 * s / c); for (let j = Math.floor(y0 / c) - m; j * c < y1 + m * c; j++) for (let i = Math.floor(x0 / c) - m; i * c < x1 + m * c; i++) { const R = cellRand(i, j, k, seed), n = count(R, lam * c * c); for (let q = 0; q < n; q++) { const px = (i + R.u()) * c, py = (j + R.u()) * c, e = count(R, kids * (0.25 + 1.5 * R.u())), wide = s * (0.6 + 0.8 * R.u()); for (let z = 0; z < e; z++) { const t = R.u() < 0.1 ? 2.2 : 0.83, x = px + wide * t * gauss(R), y = py + wide * t * gauss(R), id = hash4(i * 64 + q, j, z * 131 + k, seed + 77); if (x >= x0 && x < x1 && y >= y0 && y < y1) yield { x, y, id }; } } }
}
export interface Gap { x: number; y: number; /** half axes, m */ a: number; b: number; turn: number; /** years since the tree fell */ age: number; id: number }
/** Holes in a canopy: how many of each area falls as area^-2 from 25 to 1500 m2 (power law with exponent near 2 for many forests; form SEARCH, exponent PRIOR), long along the fall, `share` of the ground in all. */
export function* gaps(seed: number, share: number, x0: number, y0: number, x1: number, y1: number, wind = 0): Generator<Gap> {
  const lo = 25, hi = 1500, mean = Math.log(hi / lo) / (1 / lo - 1 / hi), per = -Math.log(1 - Math.min(0.6, share)) / mean; for (const p of even(seed, 9001, per, x0 - 40, y0 - 40, x1 + 40, y1 + 40)) { const u = (p.id & 65535) / 65536, A = 1 / (1 / lo - u * (1 / lo - 1 / hi)), e = 1.2 + 1.3 * ((p.id >>> 16 & 255) / 255), b = Math.sqrt(A / Math.PI / e); yield { x: p.x, y: p.y, a: b * e, b, turn: wind + 0.9 * ((p.id >>> 24) / 255 - 0.5), age: 45 * (p.id >>> 8 & 255) / 255, id: p.id }; }
}
/** 1 at the middle of a gap, 0 at its ragged edge, below 0 outside. */
export function inside(g: Gap, x: number, y: number): number { const c = Math.cos(g.turn), s = Math.sin(g.turn), u = ((x - g.x) * c + (y - g.y) * s) / g.a, v = ((y - g.y) * c - (x - g.x) * s) / g.b, w = Math.atan2(v, u), r = 1 + 0.22 * Math.sin(3 * w + (g.id & 63)) + 0.13 * Math.sin(5 * w + (g.id >>> 6 & 63)); return 1 - Math.hypot(u, v) / r; }

// Measures, for checks against field counts
/** Clark and Evans: mean distance to the nearest neighbour over what even chance gives. Under 1 clumped, over 1 spaced. Edges left out. */
export function nearest(p: { x: number; y: number }[], x0: number, y0: number, w: number, edge: number): number { let s = 0, n = 0, all = 0; const G = new Map<string, { x: number; y: number }[]>(), c = Math.max(1, w / Math.sqrt(p.length + 1) * 2); for (const q of p) { const k = `${Math.floor(q.x / c)},${Math.floor(q.y / c)}`; (G.get(k) ?? G.set(k, []).get(k)!).push(q); all++; } for (const q of p) { if (q.x < x0 + edge || q.y < y0 + edge || q.x > x0 + w - edge || q.y > y0 + w - edge) continue; let d = 1e9; const a = Math.floor(q.x / c), b = Math.floor(q.y / c); for (let r = 0; r < 40; r++) { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.max(Math.abs(i), Math.abs(j)) === r) for (const t of G.get(`${a + i},${b + j}`) ?? []) if (t !== q) d = Math.min(d, Math.hypot(t.x - q.x, t.y - q.y)); if (d < r * c) break; } s += d; n++; } return s / n * 2 * Math.sqrt(all / (w * w)); }
/** Condit and others 2000: neighbours of the same kind within r, over what even chance gives. 1 is chance. */
export function omega(p: { x: number; y: number }[], x0: number, y0: number, w: number, r: number, r0 = 0): number { let s = 0, n = 0; for (const q of p) { if (q.x < x0 + r || q.y < y0 + r || q.x > x0 + w - r || q.y > y0 + w - r) continue; n++; for (const t of p) if (t !== q) { const d = Math.hypot(t.x - q.x, t.y - q.y); if (d < r && d >= r0) s++; } } return s / n / (Math.PI * (r * r - r0 * r0) * p.length / (w * w)); }

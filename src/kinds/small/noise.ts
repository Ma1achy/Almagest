/** Chance and noise of the small world: scope.py, matter.py and num.ts of cloud/inner-zoom, a point at a time. The one hash gives the same bits here, in cell.wgsl and in the old programs. */
import { clip } from './numpy';

export function hash(...w: number[]): number { let h = 0x9e3779b9; for (const v of w) { h = Math.imul(h ^ v, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; } h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return (h ^ (h >>> 13)) >>> 0; }
export const u01 = (...w: number[]): number => (hash(...w) + 0.5) / 4294967296;
/** The same for two or three whole numbers, without a list. */
export function hash3(a: number, b: number, c: number): number {
  let h = Math.imul(0x9e3779b9 ^ a, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  h = Math.imul(h ^ b, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  h = Math.imul(h ^ c, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (((h ^ (h >>> 13)) >>> 0) + 0.5) / 4294967296;
}
/** Of whole numbers held as doubles, cut towards 0 as NumPy does. */
export const vhash = (a: number, b: number, c: number): number => hash3(Math.trunc(a), Math.trunc(b), c);
export function soft(a: number, b: number, x: number): number { const t = clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
/** Smooth value noise by cell address, -1..1. */
export function latticeNoise(x: number, y: number, s: number): number {
  const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j;
  u = u * u * u * (u * (u * 6 - 15) + 10); v = v * v * v * (v * (v * 6 - 15) + 10);
  return ((hash3(i, j, s) * 2 - 1) * (1 - u) + (hash3(i + 1, j, s) * 2 - 1) * u) * (1 - v) + ((hash3(i, j + 1, s) * 2 - 1) * (1 - u) + (hash3(i + 1, j + 1, s) * 2 - 1) * u) * v;
}
const FALL = 0.5 ** 0.8;
export function fbm(x: number, y: number, s: number, n = 5, fp = 0): number {
  let v = 0, a = 1, f = 1;
  for (let o = 0; o < n; o++) {
    if (fp && 1 / f < 2 * fp) break;
    v += a * latticeNoise(x * f + 13.7 * o, y * f + 5.3 * o, s + o); a *= FALL; f *= 2;
  }
  return v;
}
/** Nearest and next seeded point on a unit grid. One place for the answer: read it before the next call. */
export const near = { d1: 0, d2: 0, I: 0, J: 0, vx: 0, vy: 0 };
export function cells(x: number, y: number, s: number, jitter = 0.9, hexa = false): typeof near {
  if (hexa) y /= 0.866;
  const i = Math.floor(x), j = Math.floor(y), k = hexa ? 0.866 : 1; let d1 = 9, d2 = 9, I = i, J = j, vx = 0, vy = 0;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const px = i + a + 0.5 + jitter * (hash3(i + a, j + b, s) - 0.5) + (hexa ? 0.5 * (((j + b) % 2 + 2) % 2) - 0.25 : 0), py = j + b + 0.5 + jitter * (hash3(i + a, j + b, s + 1) - 0.5), d = Math.hypot(px - x, (py - y) * k);
    if (d < d1) { d2 = d1; d1 = d; I = i + a; J = j + b; vx = x - px; vy = (y - py) * k; } else if (d < d2) d2 = d;
  }
  near.d1 = d1; near.d2 = d2; near.I = I; near.J = J; near.vx = vx; near.vy = vy;
  return near;
}

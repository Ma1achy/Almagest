/** What the drawers of the small world share (draw/z.h of cloud/inner-zoom, line by line): vectors, turns, chance by the one hash, value noise and its octaves. */
import { hash } from '../noise';

export type V = [number, number, number];
const { sqrt, sin, cos, abs, max, floor, PI } = Math;
export const add = (a: V, b: V, k = 1): V => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]], dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a: V) => sqrt(dot(a, a)), scale = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k], unit = (a: V): V => scale(a, 1 / len(a));
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const u01 = (h: number) => (h + 0.5) / 4294967296;
export const ball = (u: number, v: number): V => { const z = 2 * u - 1, r = sqrt(1 - z * z), a = 2 * PI * v; return [r * cos(a), r * sin(a), z]; };
export const basis = (n: V): [V, V] => { const t = unit(abs(n[2]) < 0.9 ? cross([0, 0, 1], n) : cross([1, 0, 0], n)); return [t, cross(n, t)]; };
export const turn = (s: number): [V, V, V] => { const n = ball(u01(hash(s, 1)), u01(hash(s, 2))), [t, b] = basis(n), a = 2 * PI * u01(hash(s, 3)), c = cos(a), q = sin(a); return [add(scale(t, c), b, q), add(scale(b, c), t, -q), n]; };
const step = (h: number, v: number): number => { h = Math.imul(h ^ v, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return h ^ (h >>> 16); }, end = (h: number): number => { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return ((h ^ (h >>> 13)) >>> 0) + 0.5; };
const corner = (q: number, n: number, s: number): number => end(step(step(q, n), s));
/** Value noise, -1..1, quintic. */
export function noiseAt(px: number, py: number, pz: number, s: number): number {
  const i = floor(px), j = floor(py), k = floor(pz); let x = px - i, y = py - j, z = pz - k; x = x * x * x * (x * (x * 6 - 15) + 10); y = y * y * y * (y * (y * 6 - 15) + 10); z = z * z * z * (z * (z * 6 - 15) + 10);
  // The hash takes its words one after the other: what two corners have in common is worked out once.
  const a = step(0x9e3779b9 | 0, i), b = step(0x9e3779b9 | 0, i + 1), a0 = step(a, j), a1 = step(a, j + 1), b0 = step(b, j), b1 = step(b, j + 1);
  const p0 = corner(a0, k, s), p1 = corner(a1, k, s), q0 = corner(a0, k + 1, s), q1 = corner(a1, k + 1, s), u0 = p0 + (corner(b0, k, s) - p0) * x, u1 = p1 + (corner(b1, k, s) - p1) * x, v0 = q0 + (corner(b0, k + 1, s) - q0) * x, v1 = q1 + (corner(b1, k + 1, s) - q1) * x, u = u0 + (u1 - u0) * y, v = v0 + (v1 - v0) * y;
  return (u + (v - u) * z) / 2147483648 - 1;
}
export const noise = (p: V, s: number): number => noiseAt(p[0], p[1], p[2], s);
/** 0 to 1 between a and b. */
export const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Octaves from the wavelength L down to `low`; each fades out over an octave as the pixel `fp` outgrows it. */
export function fbm(p: V, L: number, low: number, H: number, fp: number, s: number): number {
  let a = 1, v = 0; const fall = 0.5 ** H;
  for (let o = 0; L > low; o++, L *= 0.5, a *= fall) { const w = smooth(1.5, 4, L / fp); if (w <= 0) break; v += w * a * noiseAt(p[0] / L + 17.3 * o, p[1] / L + 5.1 * o, p[2] / L + 9.7 * o, s + o); }
  return v;
}
export const smax = (a: number, b: number, k: number): number => { const h = max(k - abs(a - b), 0) / k; return max(a, b) + h * h * k * 0.25; };
/** Chance along a path: a draw a call. */
export class Rng { constructor(public s: number) {} next(): number { this.s = (this.s + 0x9e3779b9) | 0; let z = this.s; z = Math.imul(z ^ (z >>> 16), 0x85ebca6b); z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35); return u01((z ^ (z >>> 16)) >>> 0); } }

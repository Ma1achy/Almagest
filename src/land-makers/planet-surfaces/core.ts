// Vectors, integer hashing, band-limited noise and the cube-sector coordinates of surface pages.
// Positions are metres in the body's own frame, in doubles.

export type V3 = [number, number, number];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a: V3, b: V3, s: number): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => scale(a, 1 / (len(a) || 1));
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Two unit vectors spanning the plane across n. Smooth except at n = -z. */
export function basis(n: V3): [V3, V3] {
  const s = n[2] >= 0 ? 1 : -1, a = -1 / (s + n[2]), b = n[0] * n[1] * a;
  return [[1 + s * n[0] * n[0] * a, s * b, -s * n[0]], [b, s + n[1] * n[1] * a, -n[1]]];
}

// ---- hashing, streams, noise, octaves and cells: core/lattice.ts.
import { probit } from '../../core/stirs.ts';
export { NOISE_G2, Rand, cell, cells, fbmShort as fbm, hash4, lost, noise, noiseAt, shown, slope as ng } from '../../core/lattice.ts';

// ---- cube sectors: which octree column a direction belongs to.
/** Sector 0..5 (axis and sign) of a direction, and its two other coordinates in su, sv. */
export let su = 0, sv = 0;
export function sector(d: V3): number {
  const x = Math.abs(d[0]), y = Math.abs(d[1]), z = Math.abs(d[2]);
  if (x >= y && x >= z) { su = d[1]; sv = d[2]; return d[0] > 0 ? 0 : 1; }
  if (y >= z) { su = d[2]; sv = d[0]; return d[1] > 0 ? 2 : 3; }
  su = d[0]; sv = d[1]; return d[2] > 0 ? 4 : 5;
}
export function fromSector(f: number, u: number, v: number): V3 {
  const w = Math.sqrt(Math.max(0, 1 - u * u - v * v)) * (f & 1 ? -1 : 1);
  return f < 2 ? [w, u, v] : f < 4 ? [v, w, u] : [u, v, w];
}

/** Quantile of the unit normal distribution (Acklam's rational fit, 1e-9 relative; coefficients PRIOR, tested). */
export function normalQuantile(p: number): number {
  return p <= 0 ? -9 : p >= 1 ? 9 : probit(p);
}
export const normalCdf = (x: number) => { // Abramowitz-Stegun 7.1.26, 1.5e-7
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const e = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x / 2);
  return x >= 0 ? 0.5 * (1 + e) : 0.5 * (1 - e);
};

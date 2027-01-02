import { type Vector3 } from '../../../core/math/vec';
export { type Vector3 };
export { dot, add, sub, scale, add as mad, magnitude as len, scaledUnit as unit, cross } from '../../../core/math/vec';
export { smoothstep01 as smooth } from '../../../core/math/smooth';

import { type BroadSum, NOISE_G2, hash4, noise, shown, slope, fbm as octaves } from '../terrain/noise';

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function basis(n: Vector3): [Vector3, Vector3] {
  const s = n[2] >= 0 ? 1 : -1, a = -1 / (s + n[2]), b = n[0] * n[1] * a;
  return [[1 + s * n[0] * n[0] * a, s * b, -s * n[0]], [b, s + n[1] * n[1] * a, -n[1]]];
}

export { NOISE_G2, hash4, noise, shown };
export const noiseGradient: Vector3 = slope;

export { Rand, lost } from '../terrain/noise';

export function fbm(p: Vector3, l0: number, a0: number, H: number, texel: number, seed: number, lmin?: number, broad?: BroadSum) {
  return octaves(p, l0, a0, H, texel, seed, lmin, 'reciprocal', broad);
}

export const cell = { f1: 0, f2: 0, id: 0, edge: 0, toMiddle: [0, 0, 0] as Vector3 };
export function cells(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let a = 1e9, b = 1e9, id = 0, ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0;
  for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const h = hash4(ix + i, iy + j, iz + k, seed);
    const px = ix + i + 0.1 + 0.8 * (h & 1023) / 1023 - x, py = iy + j + 0.1 + 0.8 * ((h >>> 10) & 1023) / 1023 - y, pz = iz + k + 0.1 + 0.8 * ((h >>> 20) & 1023) / 1023 - z;
    const d = px * px + py * py + pz * pz;
    if (d < a) { b = a; bx = ax; by = ay; bz = az; a = d; id = h; ax = px; ay = py; az = pz; } else if (d < b) { b = d; bx = px; by = py; bz = pz; }
  }
  cell.f1 = Math.sqrt(a); cell.f2 = Math.sqrt(b); cell.id = id;
  cell.toMiddle[0] = ax; cell.toMiddle[1] = ay; cell.toMiddle[2] = az;
  const l = Math.hypot(bx - ax, by - ay, bz - az) || 1;
  cell.edge = (b - a) / (2 * l);
  return cell.f1;
}

let sectorU = 0, sectorV = 0;
export const faceU = (): number => sectorU;
export const faceV = (): number => sectorV;
export function sector(d: Vector3): number {
  const x = Math.abs(d[0]), y = Math.abs(d[1]), z = Math.abs(d[2]);
  if (x >= y && x >= z) { sectorU = d[1]; sectorV = d[2]; return d[0] > 0 ? 0 : 1; }
  if (y >= z) { sectorU = d[2]; sectorV = d[0]; return d[1] > 0 ? 2 : 3; }
  sectorU = d[0]; sectorV = d[1]; return d[2] > 0 ? 4 : 5;
}
export function fromSector(f: number, u: number, v: number): Vector3 {
  const w = Math.sqrt(Math.max(0, 1 - u * u - v * v)) * (f & 1 ? -1 : 1);
  return f < 2 ? [w, u, v] : f < 4 ? [v, w, u] : [u, v, w];
}

// source: Acklam rational fit (ESTIMATE, tested)
export function normalQuantile(p: number): number {
  if (p <= 0) return -9; if (p >= 1) return 9;
  const lo = 0.02425;
  if (p < lo || p > 1 - lo) {
    const q = Math.sqrt(-2 * Math.log(Math.min(p, 1 - p)));
    const x = (((((-7.784894002430293e-3 * q - 3.223964580411365e-1) * q - 2.400758277161838) * q - 2.549732539343734) * q + 4.374664141464968) * q + 2.938163982698783)
      / ((((7.784695709041462e-3 * q + 3.224671290700398e-1) * q + 2.445134137142996) * q + 3.754408661907416) * q + 1);
    return p < lo ? x : -x;
  }
  const q = p - 0.5, r = q * q;
  return (((((-3.969683028665376e1 * r + 2.209460984245205e2) * r - 2.759285104469687e2) * r + 1.383577518672690e2) * r - 3.066479806614716e1) * r + 2.506628277459239) * q
    / (((((-5.447609879822406e1 * r + 1.615858368580409e2) * r - 1.556989798598866e2) * r + 6.680131188771972e1) * r - 1.328068155288572e1) * r + 1);
}
export { normalCdf } from '../../../core/math/integration/erf';

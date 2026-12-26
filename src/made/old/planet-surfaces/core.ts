// @ts-nocheck
// The old makers' own text (cloud/buildings 18d744f11, photoreal/tools/objects/planet-surfaces/core.ts): only where it imports from is changed, and what it asked of files. Do not edit; ask it from outside.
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

// ---- hashing. 32-bit integer arithmetic only, so WGSL gives the same bits.
export function hash4(x: number, y: number, z: number, w: number): number {
  let h = Math.imul(x | 0, 0x8da6b343) + Math.imul(y | 0, 0xd8163841) + Math.imul(z | 0, 0xcb1ab31f) + Math.imul(w | 0, 0x165667b1) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}
/** A short stream of numbers in [0, 1) from one hash. */
export class Rand {
  s: number;
  constructor(seed: number) { this.s = seed | 0; }
  u(): number {
    this.s = Math.imul(this.s, 0x2c9277b5) + 0x3c6ef35f | 0;
    let h = this.s;
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
    h = Math.imul(h ^ (h >>> 15), 0x4cf5ad43);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  n(): number { return Math.sqrt(-2 * Math.log(1 - this.u())) * Math.cos(2 * Math.PI * this.u()); }
  dir(): V3 { const z = 2 * this.u() - 1, a = 2 * Math.PI * this.u(), r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; }
  poisson(m: number): number {
    if (m > 60) return Math.max(0, Math.round(m + Math.sqrt(m) * this.n()));
    let k = 0, p = this.u(); const l = Math.exp(-m);
    while (p > l) { k++; p *= this.u(); }
    return k;
  }
}

// ---- gradient noise, unit variance, with its gradient in ng (per cell).
export const ng: V3 = [0, 0, 0];
const NOISE_SCALE = 5.2423;           // 1 / rms of the raw sum; measured, see tests
/** Mean square gradient of `noise` within a plane, per cell squared. Measured, see tests. */
export const NOISE_G2 = 13.63;
const GX = new Float64Array(256), GY = new Float64Array(256), GZ = new Float64Array(256);
for (let i = 0; i < 256; i++) {       // spread evenly over the sphere
  const z = 1 - (2 * i + 1) / 256, a = i * 2.399963229728653, r = Math.sqrt(1 - z * z);
  GX[i] = r * Math.cos(a); GY[i] = r * Math.sin(a); GZ[i] = z;
}
export function noise(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  return noiseAt(ix, iy, iz, x - ix, y - iy, z - iz, seed);
}
/** The same with the cell and the remainder given apart: exact at any distance from the origin. */
export function noiseAt(ix: number, iy: number, iz: number, fx: number, fy: number, fz: number, seed: number): number {
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10), w = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const du = 30 * fx * fx * (fx - 1) * (fx - 1), dv = 30 * fy * fy * (fy - 1) * (fy - 1), dw = 30 * fz * fz * (fz - 1) * (fz - 1);
  let s = 0, gx = 0, gy = 0, gz = 0;
  for (let c = 0; c < 8; c++) {
    const a = c & 1, b = (c >> 1) & 1, d = c >> 2;
    const h = hash4(ix + a, iy + b, iz + d, seed) & 255;
    const X = GX[h]!, Y = GY[h]!, Z = GZ[h]!;
    const wx = a ? u : 1 - u, wy = b ? v : 1 - v, wz = d ? w : 1 - w;
    const val = X * (fx - a) + Y * (fy - b) + Z * (fz - d), k = wx * wy * wz;
    s += k * val;
    gx += k * X + (a ? du : -du) * wy * wz * val;
    gy += k * Y + (b ? dv : -dv) * wx * wz * val;
    gz += k * Z + (d ? dw : -dw) * wx * wy * val;
  }
  ng[0] = gx * NOISE_SCALE; ng[1] = gy * NOISE_SCALE; ng[2] = gz * NOISE_SCALE;
  return s * NOISE_SCALE;
}

/** Weight of a wave of this length on texels of this size: 1 above four texels, 0 below two. */
export const shown = (wavelength: number, texel: number) => smooth(2, 4, wavelength / texel);

/** Sum of octaves from wavelength l0 down to the texel, amplitude rms a0 (l/l0)^H.
 *  Returns the height; the slope variance left out below the texel is added to `lost.v`. */
export const lost = { v: 0 };
export function fbm(p: V3, l0: number, a0: number, H: number, texel: number, seed: number, lmin = 0.01): number {
  let s = 0, l = l0, a = a0;
  const q = 2 ** -H;
  for (let o = 0; o < 40 && l >= lmin; o++, l /= 2, a *= q) {
    const w = shown(l, texel);
    if (w > 0) { const f = 1 / l; s += w * a * noise(p[0] * f + 0.37 * o, p[1] * f + 0.71 * o, p[2] * f + 0.13 * o, seed + o * 131); }
    if (w < 1) {
      lost.v += (1 - w * w) * NOISE_G2 * (a / l) * (a / l);
      if (w === 0) {                    // everything finer is a geometric series
        const n = Math.max(0, Math.floor(Math.log2(l / lmin))), r = 4 ** (1 - H);
        lost.v += NOISE_G2 * (a / l) * (a / l) * (Math.abs(r - 1) < 1e-9 ? n : r * (r ** n - 1) / (r - 1));
        break;
      }
    }
  }
  return s;
}

/** Cellular pattern in the 3D lattice: nearest and second nearest distances in cells, and the id of the nearest. */
export const cell = { f1: 0, f2: 0, id: 0, edge: 0 };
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
  const l = Math.hypot(bx - ax, by - ay, bz - az) || 1;
  cell.edge = (b - a) / (2 * l);        // distance to the wall between the two
  return cell.f1;
}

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
export const normalCdf = (x: number) => { // Abramowitz-Stegun 7.1.26, 1.5e-7
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const e = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x / 2);
  return x >= 0 ? 0.5 * (1 + e) : 0.5 * (1 - e);
};

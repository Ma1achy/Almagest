/**
 * Hashed gradient noise and random streams for land, plants and all that stands on them, in doubles: one copy for every maker.
 * Two laws of octaves are kept, for lands were accepted on each: `fbm` divides by the wavelength and goes on to the least one; `fbmShort` multiplies by its inverse
 * and closes the sum of what is left out by a formula. Their last bits differ. `flat` and `space` are the same noise without its slope, summed in another order.
 */
import { cellSum, stirLand } from './stirs.ts';

export type V3 = [number, number, number];

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: V3) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const unit = (a: V3): V3 => scale(a, 1 / (len(a) || 1));
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** 32-bit integer arithmetic only, so that a shader gives the same bits. */
export const hash4 = (x: number, y: number, z: number, w: number): number => stirLand(cellSum(x, y, z, w)) >>> 0;

/** A short stream of numbers in [0, 1) from one hash. */
export class Rand {
  constructor(public s: number) { this.s = s | 0; }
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
    const l = Math.exp(-m);
    let k = 0;
    for (let p = this.u(); p > l; p *= this.u()) k++;
    return k;
  }
}

/** Mean square gradient of `noise` within a plane, per cell squared (measured there). */
export const NOISE_G2 = 13.63;
/** Gradient of the last `noise`, per cell. */
export const slope: V3 = [0, 0, 0];
const UNIT_VARIANCE = 5.2423;
const GX = new Float64Array(256), GY = new Float64Array(256), GZ = new Float64Array(256);
for (let i = 0; i < 256; i++) {
  const z = 1 - (2 * i + 1) / 256, a = i * 2.399963229728653, r = Math.sqrt(1 - z * z);
  GX[i] = r * Math.cos(a); GY[i] = r * Math.sin(a); GZ[i] = z;
}
/** Gradient noise of unit variance. */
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
  slope[0] = gx * UNIT_VARIANCE; slope[1] = gy * UNIT_VARIANCE; slope[2] = gz * UNIT_VARIANCE;
  return s * UNIT_VARIANCE;
}

/** Weight of a wave of this length on texels of this size: 1 above four texels, 0 below two. */
export const shown = (wave: number, texel: number) => smooth(2, 4, wave / texel);

/** What a sum of waves leaves out below the texel, as variance of slope. The caller clears it. */
export const lost = { v: 0 };
/** Octaves from wavelength l0 down to the texel, rms a0 (l / l0)^H. */
export function fbm(p: V3, l0: number, a0: number, H: number, texel: number, seed: number, lmin: number): number {
  const q = 2 ** -H;
  let s = 0;
  for (let o = 0, l = l0, a = a0; l >= lmin; o++, l /= 2, a *= q) {
    const w = shown(l, texel);
    if (w > 0) s += w * a * noise(p[0] / l + 0.37 * o, p[1] / l + 0.71 * o, p[2] / l + 0.13 * o, seed + o * 131);
    if (w < 1) lost.v += (1 - w * w) * NOISE_G2 * (a / l) ** 2;
  }
  return s;
}
/** The same law with the inverse of the wavelength, stopped at the texel: all that is finer is a geometric series. */
export function fbmShort(p: V3, l0: number, a0: number, H: number, texel: number, seed: number, lmin = 0.01): number {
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
/** Ridged octaves whose finer parts fade on steep ground: sharp crests, smooth valley floors. */
export function ridges(p: V3, l0: number, a0: number, H: number, texel: number, seed: number, lmin: number): number {
  const q = 2 ** -H;
  let s = 0, gx = 0, gy = 0, gz = 0;
  for (let o = 0, l = l0, a = a0; l >= lmin; o++, l *= 0.49, a *= q) {
    const w = shown(l, texel), damp = 1 / (1 + 1.6 * (gx * gx + gy * gy + gz * gz));
    if (w > 0) {
      const n = noise(p[0] / l + o * 0.7, p[1] / l + o * 0.3, p[2] / l, seed + o * 57), r = Math.sqrt(n * n + 0.01), g = -n / r * a / l;
      s += w * damp * a * (0.8 - r);
      gx += g * slope[0]; gy += g * slope[1]; gz += g * slope[2];
    }
    if (w < 1) lost.v += (1 - w * w) * NOISE_G2 * (a / l) ** 2 * 0.45;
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

const CX = new Float64Array(256), CY = new Float64Array(256), SX = new Float64Array(256), SY = new Float64Array(256), SZ = new Float64Array(256);
for (let i = 0; i < 256; i++) { const a = i / 256 * 2 * Math.PI, z = 1 - (2 * i + 1) / 256, b = i * 2.399963229728653, r = Math.sqrt(1 - z * z); CX[i] = Math.cos(a) * 4.636; CY[i] = Math.sin(a) * 4.636; SX[i] = r * Math.cos(b) * 5.2423; SY[i] = r * Math.sin(b) * 5.2423; SZ[i] = z * 5.2423; }
const corner = (x: number, y: number, s: number): number => stirLand(cellSum(x, y, 0, s)) & 255;
/** Noise on a plane, unit variance, without its slope: 4 corners. */
export function flat(x: number, y: number, s: number): number {
  s |= 0; const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10), p = corner(i, j, s), q = corner(i + 1, j, s), r = corner(i, j + 1, s), t = corner(i + 1, j + 1, s);
  const e = CX[p]! * a + CY[p]! * b, f = CX[q]! * (a - 1) + CY[q]! * b, g = CX[r]! * a + CY[r]! * (b - 1), h = CX[t]! * (a - 1) + CY[t]! * (b - 1); return (e + (f - e) * u) * (1 - v) + (g + (h - g) * u) * v;
}
/** Noise in space, unit variance, without its slope: 8 corners. */
export function space(x: number, y: number, z: number, s: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10), w = c * c * c * (c * (c * 6 - 15) + 10);
  let o = 0; for (let d = 0; d < 2; d++) { let q = 0; for (let e = 0; e < 2; e++) { const m = hash4(i, j + e, k + d, s) & 255, n = hash4(i + 1, j + e, k + d, s) & 255, B = b - e, C = c - d, p = SX[m]! * a + SY[m]! * B + SZ[m]! * C, r = SX[n]! * (a - 1) + SY[n]! * B + SZ[n]! * C; q += (e ? v : 1 - v) * (p + (r - p) * u); } o += (d ? w : 1 - w) * q; } return o;
}

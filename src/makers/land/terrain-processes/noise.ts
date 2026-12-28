// source: cloud/planet-land-2 planet-surfaces/core.ts
import { tape } from '../../../core/tape/record';
import type { Vector3 } from '../../../core/physics/light/sunlight';

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: Vector3) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const scale = (a: Vector3, s: number): Vector3 => [a[0] * s, a[1] * s, a[2] * s];
export const add = (a: Vector3, b: Vector3): Vector3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const unit = (a: Vector3): Vector3 => scale(a, 1 / (len(a) || 1));
export const cross = (a: Vector3, b: Vector3): Vector3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function hash4(x: number, y: number, z: number, w: number): number {
  let h = Math.imul(x | 0, 0x8da6b343) + Math.imul(y | 0, 0xd8163841) + Math.imul(z | 0, 0xcb1ab31f) + Math.imul(w | 0, 0x165667b1) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}

export class Rand {
  constructor(private s: number) { this.s = s | 0; }
  u(): number {
    this.s = Math.imul(this.s, 0x2c9277b5) + 0x3c6ef35f | 0;
    let h = this.s;
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
    h = Math.imul(h ^ (h >>> 15), 0x4cf5ad43);
    const v = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    return tape ? tape.draw('rand', String(this.s), v) : v;
  }
  skip(times: number): void { for (let k = 0; k < times; k++) this.s = Math.imul(this.s, 0x2c9277b5) + 0x3c6ef35f | 0; }
  n(): number { return Math.sqrt(-2 * Math.log(1 - this.u())) * Math.cos(2 * Math.PI * this.u()); }
  dir(): Vector3 { const z = 2 * this.u() - 1, a = 2 * Math.PI * this.u(), r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; }
  poisson(m: number): number {
    if (m > 60) return Math.max(0, Math.round(m + Math.sqrt(m) * this.n()));
    const l = Math.exp(-m);
    let k = 0;
    for (let p = this.u(); p > l; p *= this.u()) k++;
    return k;
  }
}

// source: measured mean square gradient of noise
export const NOISE_G2 = 13.63;
export const slope: Vector3 = [0, 0, 0];
const UNIT_VARIANCE = 5.2423;
const GX = new Float64Array(256), GY = new Float64Array(256), GZ = new Float64Array(256);
for (let i = 0; i < 256; i++) {
  const z = 1 - (2 * i + 1) / 256, a = i * 2.399963229728653, r = Math.sqrt(1 - z * z);
  GX[i] = r * Math.cos(a); GY[i] = r * Math.sin(a); GZ[i] = z;
}
export function gradientNoise3D(
  x: number,
  y: number,
  z: number,
  seed: number,
  hashFn: (ix: number, iy: number, iz: number, seed: number) => number,
  gradOut?: Vector3,
): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const w = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const du = gradOut ? 30 * fx * fx * (fx - 1) * (fx - 1) : 0;
  const dv = gradOut ? 30 * fy * fy * (fy - 1) * (fy - 1) : 0;
  const dw = gradOut ? 30 * fz * fz * (fz - 1) * (fz - 1) : 0;
  let s = 0, gx = 0, gy = 0, gz = 0;
  for (let c = 0; c < 8; c++) {
    const a = c & 1, b = (c >> 1) & 1, d = c >> 2, h = hashFn(ix + a, iy + b, iz + d, seed) & 255;
    const X = GX[h]!, Y = GY[h]!, Z = GZ[h]!;
    const wx = a ? u : 1 - u, wy = b ? v : 1 - v, wz = d ? w : 1 - w;
    const val = X * (fx - a) + Y * (fy - b) + Z * (fz - d), k = wx * wy * wz;
    s += k * val;
    if (gradOut) {
      gx += k * X + (a ? du : -du) * wy * wz * val;
      gy += k * Y + (b ? dv : -dv) * wx * wz * val;
      gz += k * Z + (d ? dw : -dw) * wx * wy * val;
    }
  }
  if (gradOut) { gradOut[0] = gx * UNIT_VARIANCE; gradOut[1] = gy * UNIT_VARIANCE; gradOut[2] = gz * UNIT_VARIANCE; }
  return s * UNIT_VARIANCE;
}
export function noise(x: number, y: number, z: number, seed: number, gradOut?: Vector3): number {
  return gradientNoise3D(x, y, z, seed, hash4, gradOut);
}

export const shown = (wave: number, texel: number) => smooth(2, 4, wave / texel);

export const lost = { v: 0 };
export function fbm(p: Vector3, l0: number, a0: number, H: number, texel: number, seed: number, lmin: number): number {
  const q = 2 ** -H;
  let s = 0;
  for (let o = 0, l = l0, a = a0; l >= lmin; o++, l /= 2, a *= q) {
    const w = shown(l, texel);
    if (w > 0) s += w * a * noise(p[0] / l + 0.37 * o, p[1] / l + 0.71 * o, p[2] / l + 0.13 * o, seed + o * 131);
    if (w < 1) lost.v += (1 - w * w) * NOISE_G2 * (a / l) ** 2;
  }
  return s;
}
export function ridges(p: Vector3, l0: number, a0: number, H: number, texel: number, seed: number, lmin: number): number {
  const q = 2 ** -H;
  let s = 0, gx = 0, gy = 0, gz = 0;
  for (let o = 0, l = l0, a = a0; l >= lmin; o++, l *= 0.49, a *= q) {
    const w = shown(l, texel), damp = 1 / (1 + 1.6 * (gx * gx + gy * gy + gz * gz));
    if (w > 0) {
      const n = noise(p[0] / l + o * 0.7, p[1] / l + o * 0.3, p[2] / l, seed + o * 57, slope), r = Math.sqrt(n * n + 0.01), g = -n / r * a / l;
      s += w * damp * a * (0.8 - r);
      gx += g * slope[0]; gy += g * slope[1]; gz += g * slope[2];
    }
    if (w < 1) lost.v += (1 - w * w) * NOISE_G2 * (a / l) ** 2 * 0.45;
  }
  return s;
}

// source: cloud/planet-land-2 planet-surfaces/core.ts
import { sin, cos } from '../../../core/math/det';
import type { Vector3 } from '../../../core/physics/light/sunlight';

const UNIT_VARIANCE = 5.2423;
const GX = new Float64Array(256), GY = new Float64Array(256), GZ = new Float64Array(256);
for (let i = 0; i < 256; i++) {
  const z = 1 - (2 * i + 1) / 256, a = i * 2.399963229728653, r = Math.sqrt(1 - z * z);
  GX[i] = r * cos(a); GY[i] = r * sin(a); GZ[i] = z;
}
export const gradientTable = () => Float64Array.of(...GX, ...GY, ...GZ);

function fade(x: number): number {
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function projection(h: number, x: number, y: number, z: number): number {
  return GX[h]! * x + GY[h]! * y + GZ[h]! * z;
}

type LatticeHash = (ix: number, iy: number, iz: number, seed: number) => number;

export class GradientNoiseRow {
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly values: Float64Array;

  constructor(count: number) {
    this.x = new Float64Array(count);
    this.y = new Float64Array(count);
    this.values = new Float64Array(count);
  }

  sample(z: number, seed: number, hashFn: LatticeHash): void {
    const xs = this.x, ys = this.y, out = this.values;
    const iz = Math.floor(z), fz = z - iz, w = fade(fz);
    let i = 0;
    while (i < out.length) {
      const ix = Math.floor(xs[i]!), iy = Math.floor(ys[i]!);
      const h000 = hashFn(ix, iy, iz, seed) & 255, h100 = hashFn(ix + 1, iy, iz, seed) & 255;
      const h010 = hashFn(ix, iy + 1, iz, seed) & 255, h110 = hashFn(ix + 1, iy + 1, iz, seed) & 255;
      const h001 = hashFn(ix, iy, iz + 1, seed) & 255, h101 = hashFn(ix + 1, iy, iz + 1, seed) & 255;
      const h011 = hashFn(ix, iy + 1, iz + 1, seed) & 255, h111 = hashFn(ix + 1, iy + 1, iz + 1, seed) & 255;
      do {
        const x = xs[i]! - ix, y = ys[i]! - iy, u = fade(x), v = fade(y);
        const left = (1 - u) * (1 - v), right = u * (1 - v), upperLeft = (1 - u) * v, upperRight = u * v;
        let sum = 0;
        sum += left * (1 - w) * projection(h000, x, y, fz);
        sum += right * (1 - w) * projection(h100, x - 1, y, fz);
        sum += upperLeft * (1 - w) * projection(h010, x, y - 1, fz);
        sum += upperRight * (1 - w) * projection(h110, x - 1, y - 1, fz);
        sum += left * w * projection(h001, x, y, fz - 1);
        sum += right * w * projection(h101, x - 1, y, fz - 1);
        sum += upperLeft * w * projection(h011, x, y - 1, fz - 1);
        sum += upperRight * w * projection(h111, x - 1, y - 1, fz - 1);
        out[i++] = sum * UNIT_VARIANCE;
      } while (i < out.length && Math.floor(xs[i]!) === ix && Math.floor(ys[i]!) === iy);
    }
  }
}

// source: OURS, neighbouring texels lie in one cell of all but the finest waves, so its eight corners are hashed once and kept
const KEPT = 1024;
const keptBy: (LatticeHash | undefined)[] = Array.from({ length: KEPT }, () => undefined);
const keptAt = new Float64Array(4 * KEPT), keptCorners = new Uint8Array(8 * KEPT);

function corners(ix: number, iy: number, iz: number, seed: number, hashFn: LatticeHash): number {
  const slot = (Math.imul(ix, 73) + Math.imul(iy, 179) + Math.imul(iz, 283) + Math.imul(seed, 37)) & KEPT - 1, at = 4 * slot, first = 8 * slot;
  if (keptBy[slot] === hashFn && keptAt[at] === ix && keptAt[at + 1] === iy && keptAt[at + 2] === iz && keptAt[at + 3] === seed) return first;
  for (let c = 0; c < 8; c++) keptCorners[first + c] = hashFn(ix + (c & 1), iy + (c >> 1 & 1), iz + (c >> 2), seed);
  keptBy[slot] = hashFn;
  keptAt[at] = ix; keptAt[at + 1] = iy; keptAt[at + 2] = iz; keptAt[at + 3] = seed;
  return first;
}

export function gradientNoise3D(
  x: number,
  y: number,
  z: number,
  seed: number,
  hashFn: LatticeHash,
  gradOut?: Vector3,
): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), o = corners(ix, iy, iz, seed, hashFn);
  const x0 = x - ix, y0 = y - iy, z0 = z - iz, x1 = x0 - 1, y1 = y0 - 1, z1 = z0 - 1;
  const u1 = fade(x0), v1 = fade(y0), w1 = fade(z0), u0 = 1 - u1, v0 = 1 - v1, w0 = 1 - w1;
  const a = keptCorners[o]!, b = keptCorners[o + 1]!, c = keptCorners[o + 2]!, d = keptCorners[o + 3]!, e = keptCorners[o + 4]!, f = keptCorners[o + 5]!, g = keptCorners[o + 6]!, h = keptCorners[o + 7]!;
  const A = projection(a, x0, y0, z0), B = projection(b, x1, y0, z0), C = projection(c, x0, y1, z0), D = projection(d, x1, y1, z0);
  const E = projection(e, x0, y0, z1), F = projection(f, x1, y0, z1), G = projection(g, x0, y1, z1), H = projection(h, x1, y1, z1);
  const p = u0 * v0, q = u1 * v0, r = u0 * v1, s = u1 * v1;
  const kA = p * w0, kB = q * w0, kC = r * w0, kD = s * w0, kE = p * w1, kF = q * w1, kG = r * w1, kH = s * w1;
  if (gradOut) {
    const du = 30 * x0 * x0 * x1 * x1, dv = 30 * y0 * y0 * y1 * y1, dw = 30 * z0 * z0 * z1 * z1;
    const xA = du * v0 * w0, xC = du * v1 * w0, xE = du * v0 * w1, xG = du * v1 * w1;
    const yA = dv * u0 * w0, yB = dv * u1 * w0, yE = dv * u0 * w1, yF = dv * u1 * w1;
    const zA = dw * u0 * v0, zB = dw * u1 * v0, zC = dw * u0 * v1, zD = dw * u1 * v1;
    gradOut[0] = ((kA * GX[a]! - xA * A) + (kB * GX[b]! + xA * B) + (kC * GX[c]! - xC * C) + (kD * GX[d]! + xC * D) + (kE * GX[e]! - xE * E) + (kF * GX[f]! + xE * F) + (kG * GX[g]! - xG * G) + (kH * GX[h]! + xG * H)) * UNIT_VARIANCE;
    gradOut[1] = ((kA * GY[a]! - yA * A) + (kB * GY[b]! - yB * B) + (kC * GY[c]! + yA * C) + (kD * GY[d]! + yB * D) + (kE * GY[e]! - yE * E) + (kF * GY[f]! - yF * F) + (kG * GY[g]! + yE * G) + (kH * GY[h]! + yF * H)) * UNIT_VARIANCE;
    gradOut[2] = ((kA * GZ[a]! - zA * A) + (kB * GZ[b]! - zB * B) + (kC * GZ[c]! - zC * C) + (kD * GZ[d]! - zD * D) + (kE * GZ[e]! + zA * E) + (kF * GZ[f]! + zB * F) + (kG * GZ[g]! + zC * G) + (kH * GZ[h]! + zD * H)) * UNIT_VARIANCE;
  }
  return (kA * A + kB * B + kC * C + kD * D + kE * E + kF * F + kG * G + kH * H) * UNIT_VARIANCE;
}

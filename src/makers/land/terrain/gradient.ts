// source: cloud/planet-land-2 planet-surfaces/core.ts
import { sin, cos } from '../../../core/math/det';
import type { Vector3 } from '../../../core/physics/light/sunlight';

const UNIT_VARIANCE = 5.2423;
const GX = new Float64Array(256), GY = new Float64Array(256), GZ = new Float64Array(256);
for (let i = 0; i < 256; i++) {
  const z = 1 - (2 * i + 1) / 256, a = i * 2.399963229728653, r = Math.sqrt(1 - z * z);
  GX[i] = r * cos(a); GY[i] = r * sin(a); GZ[i] = z;
}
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

export function gradientNoise3D(
  x: number,
  y: number,
  z: number,
  seed: number,
  hashFn: LatticeHash,
  gradOut?: Vector3,
): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fade(fx), v = fade(fy), w = fade(fz);
  const du = gradOut ? 30 * fx * fx * (fx - 1) * (fx - 1) : 0;
  const dv = gradOut ? 30 * fy * fy * (fy - 1) * (fy - 1) : 0;
  const dw = gradOut ? 30 * fz * fz * (fz - 1) * (fz - 1) : 0;
  let s = 0, gx = 0, gy = 0, gz = 0;
  for (let c = 0; c < 8; c++) {
    const a = c & 1, b = (c >> 1) & 1, d = c >> 2, h = hashFn(ix + a, iy + b, iz + d, seed) & 255;
    const wx = a ? u : 1 - u, wy = b ? v : 1 - v, wz = d ? w : 1 - w;
    const val = projection(h, fx - a, fy - b, fz - d), k = wx * wy * wz;
    s += k * val;
    if (gradOut) {
      const X = GX[h]!, Y = GY[h]!, Z = GZ[h]!;
      gx += k * X + (a ? du : -du) * wy * wz * val;
      gy += k * Y + (b ? dv : -dv) * wx * wz * val;
      gz += k * Z + (d ? dw : -dw) * wx * wy * val;
    }
  }
  if (gradOut) { gradOut[0] = gx * UNIT_VARIANCE; gradOut[1] = gy * UNIT_VARIANCE; gradOut[2] = gz * UNIT_VARIANCE; }
  return s * UNIT_VARIANCE;
}

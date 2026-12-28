// source: cloud/wild-worlds a1f5b459d wild-worlds/land.ts
import { GradientNoiseRow, hash4 } from '../../../land/terrain/noise';

const row = new GradientNoiseRow(3);

export function ridges(x: number, y: number, w: number, fp: number, seed: number, sharp = 1): number {
  let a = 0.5, h = 0, gx = 0, gy = 0, X = x / w + 3.1, Y = y / w - 1.7, l = w;
  for (let i = 0; i < 12 && l > fp * 1.5; i++) {
    const e = 0.03;
    row.x[0] = row.x[2] = X;
    row.x[1] = X + e;
    row.y[0] = row.y[1] = Y;
    row.y[2] = Y + e;
    row.sample(0.5 + i, seed, hash4);
    const n = row.values[0]!, dx = (row.values[1]! - n) / e, dy = (row.values[2]! - n) / e;
    const s = n > 0 ? -1 : 1, r = Math.max(0, 1 - Math.abs(n)) ** (1 + sharp);
    gx += a * dx * s;
    gy += a * dy * s;
    h += a * r / (1 + 0.9 * (gx * gx + gy * gy));
    a *= 0.5;
    l *= 0.5;
    const u = X * 1.6 + Y * 1.2, v = Y * 1.6 - X * 1.2;
    X = u + 5.3;
    Y = v + 1.9;
  }
  return h;
}

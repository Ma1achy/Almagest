// Maps read by the picture: a periodic square with coarser copies, cubic close up; and a way to cover any area with one square
// without a visible repeat (three shifted copies on a triangle lattice, each owning its own ground).
import { hash4 } from '../planet-surfaces/core.ts';

export class Tile {
  n: number; dx: number; lv: Float32Array[]; wrap: boolean;
  constructor(h: Float32Array, n: number, dx: number, wrap = true) {
    this.n = n; this.dx = dx; this.wrap = wrap; this.lv = [h];
    for (let m = n; m > 4; m >>= 1) { const a = this.lv.at(-1)!, k = m >> 1, b = new Float32Array(k * k); for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) b[y * k + x] = (a[2 * y * m + 2 * x]! + a[2 * y * m + 2 * x + 1]! + a[(2 * y + 1) * m + 2 * x]! + a[(2 * y + 1) * m + 2 * x + 1]!) / 4; this.lv.push(b); }
  }
  /** Value at x, y metres with detail down to fp metres. */
  at(x: number, y: number, fp: number): number {
    const l = Math.max(0, Math.min(this.lv.length - 1.001, Math.log2(fp / this.dx))), i = l | 0, t = l - i;
    if (fp < this.dx * 0.6) return this.cubic(x, y); const a = this.lin(x, y, i); return t < 0.02 ? a : a * (1 - t) + t * this.lin(x, y, i + 1);
  }
  lin(x: number, y: number, l: number): number {
    const n = this.n >> l, k = 1 / (this.dx * (1 << l)), a = this.lv[l]!, u = x * k - 0.5, v = y * k - 0.5, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, m = n - 1;
    const i0 = this.w(i, m), i1 = this.w(i + 1, m), j0 = this.w(j, m) * n, j1 = this.w(j + 1, m) * n; return (a[j0 + i0]! * (1 - f) + a[j0 + i1]! * f) * (1 - g) + (a[j1 + i0]! * (1 - f) + a[j1 + i1]! * f) * g;
  }
  private w(i: number, m: number) { return this.wrap ? i & m : i < 0 ? 0 : i > m ? m : i; }
  cubic(x: number, y: number): number {
    const n = this.n, m = n - 1, a = this.lv[0]!, u = x / this.dx - 0.5, v = y / this.dx - 0.5, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j;
    // quadratic-smooth B-spline would round the crests; Catmull-Rom keeps them
    const X0 = f * (-0.5 + f * (1 - 0.5 * f)), X1 = 1 + f * f * (-2.5 + 1.5 * f), X2 = f * (0.5 + f * (2 - 1.5 * f)), X3 = f * f * (-0.5 + 0.5 * f), Y0 = g * (-0.5 + g * (1 - 0.5 * g)), Y1 = 1 + g * g * (-2.5 + 1.5 * g), Y2 = g * (0.5 + g * (2 - 1.5 * g)), Y3 = g * g * (-0.5 + 0.5 * g);
    const a0 = this.w(i - 1, m), a1 = this.w(i, m), a2 = this.w(i + 1, m), a3 = this.w(i + 2, m); let s = 0;
    for (let q = 0; q < 4; q++) { const r = this.w(j - 1 + q, m) * n; s += (q === 0 ? Y0 : q === 1 ? Y1 : q === 2 ? Y2 : Y3) * (X0 * a[r + a0]! + X1 * a[r + a1]! + X2 * a[r + a2]! + X3 * a[r + a3]!); } return s;
  }
}
/** Which copies own this ground: shifts and weights of up to three. */
export const own = { k: 0, x: [0, 0, 0], y: [0, 0, 0], w: [0, 0, 0] };
export function quilt(x: number, y: number, size: number, seed: number, sharp = 14): void {
  const u = (x - y * 0.57735027) / size, v = y * 1.15470054 / size, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, up = f + g < 1; let s = 0; own.k = 0;
  for (let c = 0; c < 3; c++) {
    const a = c === 0 ? (up ? 0 : 1) : c === 1 ? 1 : 0, b = c === 0 ? (up ? 0 : 1) : c === 1 ? 0 : 1, wt = c === 0 ? (up ? 1 - f - g : f + g - 1) : c === 1 ? (up ? f : 1 - g) : (up ? g : 1 - f), p = wt ** sharp; if (p < 1e-9) continue;
    const h = i + a === 0 && j + b === 0 ? 0 : hash4(i + a, j + b, 17, seed), q = own.k++; own.x[q] = (h & 0xffff) / 65536; own.y[q] = (h >>> 16) / 65536; own.w[q] = p; s += p;
  }
  let k = 0; for (let q = 0; q < own.k; q++) { const w = own.w[q]! / s - 0.01; if (w > 0) { own.x[k] = own.x[q]!; own.y[k] = own.y[q]!; own.w[k++] = w; } } own.k = k; let t = 0; for (let q = 0; q < k; q++) t += own.w[q]!; for (let q = 0; q < k; q++) own.w[q]! /= t;
}
export function quilted(t: Tile, x: number, y: number, fp: number, seed: number): number {
  const L = t.n * t.dx; quilt(x, y, L * 0.8, seed); let s = 0; for (let q = 0; q < own.k; q++) s += own.w[q]! * t.at(x + own.x[q]! * L, y + own.y[q]! * L, fp); return s;
}

/**
 * Light microscopes (scope.py of cloud/inner-zoom). Living things are nearly clear: what is seen is light bent (phase), taken away (pigment) or thrown aside (edges).
 * Makers add optical path and pigment at a depth; the optics turns that into the picture of the chosen instrument, blurred by the true limit of light and by defocus.
 */
import { blur, counts, gradient } from '../numpy';

export type RGB = readonly [number, number, number];
/** A picture as the old programs had it: 0 to 1 as shown on a screen, three numbers a pixel, top row first. `cover`: share of each pixel that is the thing, 1 where left out. */
export interface Picture { w: number; h: number; a: Float64Array; cover?: Float64Array }
/** What part of a thing a picture shows: its width, and its middle from the old picture's middle, in the maker's own unit. */
export interface Window { field: number; w: number; h: number; cx: number; cy: number }

/** The three bands, um. */
export const LAM: RGB = [0.610, 0.550, 0.465];
/** Share of light one um of chloroplast takes, red green blue. */
export const GREEN: RGB = [0.42, 0.10, 0.95];
export const GOLD: RGB = [0.16, 0.30, 0.95], RED: RGB = [0.10, 0.75, 0.55], CYAN: RGB = [0.60, 0.22, 0.40], DUST: RGB = [0.35, 0.5, 0.75];

/** Thickness of an egg of half axes a, b, seen from above; its third axis is b. */
export const ball = (x: number, y: number, a: number, b = a): number => { const q = 1 - (x / a) ** 2 - (y / b) ** 2; return q > 0 ? 2 * b * Math.sqrt(q) : 0; };
/** Thickness of a round-ended rod along x. */
export const rod = (x: number, y: number, L: number, r: number): number => { const d = Math.max(Math.abs(x) - L, 0), q = r * r - d * d - y * y; return q > 0 ? 2 * Math.sqrt(q) : 0; };

/** A piece of the picture round a thing, and the plane it lies in. */
export interface Seat { x0: number; x1: number; y0: number; y1: number; cx: number; cy: number; c: number; s: number; k: number }
export type Mode = 'dic' | 'dark' | 'glow' | 'bright';
export class View {
  readonly px: number; readonly z: number[];
  readonly phase: Float32Array[]; readonly take: (Float32Array | undefined)[]; readonly glow: (Float32Array | undefined)[]; readonly haze: (Float32Array | undefined)[];
  readonly W: number; readonly H: number;
  /** field: um across. deep: half depth in um covered by the planes. */
  constructor(readonly win: Window, readonly na = 0.8, planes = 5, deep = 20) {
    this.W = win.w; this.H = win.h; this.px = win.field / win.w;
    this.z = Array.from({ length: planes }, (_, i) => planes > 1 ? -deep + i * 2 * deep / (planes - 1) : 0);
    const n = this.W * this.H; this.phase = this.z.map(() => new Float32Array(n)); this.take = this.z.map(() => undefined); this.glow = this.z.map(() => undefined); this.haze = this.z.map(() => undefined);
  }
  three(list: (Float32Array | undefined)[], k: number): Float32Array { return list[k] ??= new Float32Array(3 * this.W * this.H); }
  one(list: (Float32Array | undefined)[], k: number): Float32Array { return list[k] ??= new Float32Array(this.W * this.H); }
  /** Where a thing at x, y, turned by a and reaching r, lies in the picture. Null if out of sight. */
  at(x: number, y: number, a: number, r: number, z = 0): Seat | null {
    const cx = this.W / 2 + (x - this.win.cx) / this.px, cy = this.H / 2 - (y - this.win.cy) / this.px, R = r / this.px + 2;
    const x0 = Math.max(0, Math.trunc(cx - R)), x1 = Math.min(this.W, Math.trunc(cx + R) + 1), y0 = Math.max(0, Math.trunc(cy - R)), y1 = Math.min(this.H, Math.trunc(cy + R) + 1);
    if (x0 >= x1 || y0 >= y1) return null;
    let k = 0; this.z.forEach((v, i) => { if (Math.abs(v - z) < Math.abs(this.z[k]! - z)) k = i; });
    return { x0, x1, y0, y1, cx, cy, c: Math.cos(a), s: Math.sin(a), k };
  }
  /** Every pixel of a seat, with its place on the thing's own axes, um. */
  each(w: Seat, f: (X: number, Y: number, i: number) => void): void {
    for (let j = w.y0; j < w.y1; j++) for (let i = w.x0; i < w.x1; i++) {
      const X = (i + 0.5 - w.cx) * this.px, Y = (w.cy - j - 0.5) * this.px;
      f(X * w.c + Y * w.s, Y * w.c - X * w.s, j * this.W + i);
    }
  }
  /** t: thickness, um; dn: index over water; pig: loss by band for one um. Packed membranes throw light aside: that is `haze` when none is given. */
  add(k: number, i: number, dn: number, t: number, pig?: RGB | null, amount = 1, haze = 0): void {
    if (t === 0) return;
    this.phase[k]![i]! += dn * t;
    if (pig) { const T = this.three(this.take, k); for (let b = 0; b < 3; b++) T[3 * i + b]! += t * amount * pig[b]!; haze = haze || 0.22 * amount; }
    if (haze) this.one(this.haze, k)[i]! += haze * t;
  }
  psf(z: number, lam: number): number { const sharp = 0.21 * lam / this.na, wide = Math.abs(z) * Math.tan(Math.asin(Math.min(this.na / 1.33, 0.95))) * 0.42; return Math.hypot(sharp, wide) / this.px; }
  /** What is left of the light, and what is added to it, three numbers a pixel. */
  sums(mode: Mode): { T: Float64Array; D: Float64Array } {
    const { W, H, px } = this, n = W * H, band = (a: Float32Array, b: number) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = a[3 * i + b]!; return o; };
    const T = new Float64Array(3 * n).fill(1), D = new Float64Array(3 * n);
    this.z.forEach((z, k) => {
      const raw = this.phase[k]!, take = this.take[k], haze = this.haze[k];
      if (!take && !raw.some(x => x !== 0)) return;
      const [ry, rx] = mode === 'dark' ? gradient(raw, W, H, px) : [raw, raw];
      LAM.forEach((lam, b) => {
        const q = this.psf(z, lam), t = take && blur(band(take, b), W, H, q);
        if (t) for (let i = 0; i < n; i++) T[3 * i + b]! *= Math.exp(-t[i]!);
        if (mode === 'dic') { const [gy, gx] = gradient(blur(raw, W, H, q), W, H, px); for (let i = 0; i < n; i++) D[3 * i + b]! += (gx[i]! * 0.8 + gy[i]! * 0.6) / lam; }
        if (mode === 'dark') {
          const e = new Float64Array(n); for (let i = 0; i < n; i++) e[i] = 1.6 * Math.min(Math.sqrt(rx[i]! * rx[i]! + ry[i]! * ry[i]!) / lam, 1.6) ** 1.5;
          const edge = blur(e.map(x => x * (0.55 / lam) ** 0.5), W, H, q), soft = haze && blur(haze, W, H, q);
          for (let i = 0; i < n; i++) D[3 * i + b]! += edge[i]! + (soft ? soft[i]! * (0.55 / lam) ** 2 : 0);
        }
      });
    });
    return { T, D };
  }
  picture(mode: Mode, per = 700, gain = 1, seed = 1): Picture {
    const { W, H, px } = this, n = W * H, out = new Float64Array(3 * n), band = (a: Float32Array, b: number) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = a[3 * i + b]!; return o; }, end = () => { const c = counts(out, per, seed); for (let i = 0; i < c.length; i++) c[i] = Math.min(Math.max(c[i]!, 0), 1); return { w: W, h: H, a: c }; };
    if (mode === 'glow') {
      this.z.forEach((z, k) => { const g = this.glow[k]; if (g) for (let b = 0; b < 3; b++) { const s = blur(band(g, b), W, H, this.psf(z * 0.4, LAM[b]!)); for (let i = 0; i < n; i++) out[3 * i + b]! += s[i]!; } });
      for (let i = 0; i < 3 * n; i++) out[i] = 1 - Math.exp(-out[i]! * gain);
      return end();
    }
    const { T, D } = this.sums(mode);
    if (mode === 'bright') {
      const sum = new Float64Array(n); for (const p of this.phase) for (let i = 0; i < n; i++) sum[i]! += p[i]!;
      const [gy, gx] = gradient(sum, W, H, px), yy = gradient(gy, W, H, px)[0], xx = gradient(gx, W, H, px)[1], lap = blur(yy.map((v, i) => v + xx[i]!), W, H, this.psf(0.6, 0.55));
      for (let i = 0; i < n; i++) for (let b = 0; b < 3; b++) out[3 * i + b] = T[3 * i + b]! * Math.min(Math.max(1 - 0.05 * gain * lap[i]!, 0.3), 1.6) * [0.93, 0.915, 0.86][b]!;
    }
    if (mode === 'dic') for (let i = 0; i < 3 * n; i++) out[i] = T[i]! * Math.min(Math.max(0.52 + 0.48 * Math.tanh(0.95 * gain * D[i]!), 0), 1.2) * [0.95, 0.945, 0.92][i % 3]!;
    if (mode === 'dark') for (let i = 0; i < 3 * n; i++) out[i] = (1 - Math.exp(-gain * (D[i]! * T[i]! ** 1.2 + 0.004))) * [1, 0.97, 0.9][i % 3]!;
    return end();
  }
}

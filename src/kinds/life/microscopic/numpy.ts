import { Fft, type Transform } from '../../../core/math/mixed-radix';
import { PcgGenerator as Generator } from '../../../core/random/dice';
export { Generator };

export type Arr = Float64Array | Float32Array;
export function gradient(a: Arr, w: number, h: number, px = 1): [down: Float64Array, along: Float64Array] {
  const y = new Float64Array(w * h), x = new Float64Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0, o = j * w; i < w; i++, o++) {
    x[o] = i === 0 ? (a[o + 1]! - a[o]!) / px : i === w - 1 ? (a[o]! - a[o - 1]!) / px : (a[o + 1]! - a[o - 1]!) / (2 * px);
    y[o] = j === 0 ? (a[o + w]! - a[o]!) / px : j === h - 1 ? (a[o]! - a[o - w]!) / px : (a[o + w]! - a[o - w]!) / (2 * px);
  }
  return [y, x];
}
export function percentiles(a: Arr, qs: readonly number[]): number[] {
  const s = Float64Array.from(a).sort(), n = s.length;
  return qs.map(q => { const t = (n - 1) * q / 100, i = Math.min(Math.floor(t), n - 1), u = t - i, p = s[i]!, r = s[Math.min(i + 1, n - 1)]!; return u >= 0.5 ? r - (r - p) * (1 - u) : p + (r - p) * u; });
}
export const linspace = (a: number, b: number, n: number): Float64Array => Float64Array.from({ length: n }, (_, i) => i === n - 1 && n > 1 ? b : a + i * ((b - a) / Math.max(n - 1, 1)));
export function interp(x: number, xs: Arr, ys: Arr, right = ys[ys.length - 1]!): number {
  const n = xs.length;
  if (x > xs[n - 1]!) return right;
  if (x <= xs[0]!) return ys[0]!;
  let a = 0, b = n - 1;
  while (b - a > 1) { const m = a + b >> 1; if (xs[m]! <= x) a = m; else b = m; }
  if (x === xs[b]) return ys[b]!;
  return ys[a]! + (ys[b]! - ys[a]!) / (xs[b]! - xs[a]!) * (x - xs[a]!);
}
export const mean = (a: Arr): number => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]!; return s / a.length; };
export const std = (a: Arr, m = mean(a)): number => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i]! - m) ** 2; return Math.sqrt(s / a.length); };
export const clip = (x: number, a: number, b: number): number => x < a ? a : x > b ? b : x;
export const square = (x: number): number => x * x;

export function filtered(a: Float64Array, w: number, h: number, gain: (fy: number, fx: number) => number): Float64Array {
  const re = Float64Array.from(a), im = new Float64Array(w * h), fr = (i: number, n: number) => (i < (n + 1) >> 1 ? i : i - n) / n, R = Fft.of(w), C = Fft.of(h), cr = new Float64Array(h), ci = new Float64Array(h);
  for (let j = 0; j < h; j++) R.run(re.subarray(j * w, (j + 1) * w), im.subarray(j * w, (j + 1) * w));
  for (let i = 0; i < w; i++) {
    for (let j = 0; j < h; j++) { cr[j] = re[j * w + i]!; ci[j] = im[j * w + i]!; }
    C.run(cr, ci);
    for (let j = 0; j < h; j++) { const g = gain(fr(j, h), fr(i, w)); cr[j]! *= g; ci[j]! *= -g; }
    C.run(cr, ci);
    for (let j = 0; j < h; j++) { re[j * w + i] = cr[j]! / h; im[j * w + i] = ci[j]! / h; }
  }
  for (let j = 0; j < h; j++) R.run(re.subarray(j * w, (j + 1) * w), im.subarray(j * w, (j + 1) * w));
  return re.map(x => x / w);
}
// source: cloud/inner-zoom dense.py (blur)
export function blur(a: Arr, w: number, h: number, s: number): Float64Array {
  if (s <= 0.05) return Float64Array.from(a);
  const p = Math.trunc(Math.min(3 * s + 2, 200)), mirror = p < Math.min(h, w), W = w + 2 * p, H = h + 2 * p, out = new Float64Array(w * h);
  const at = (i: number, n: number) => mirror ? i < 0 ? -i : i >= n ? 2 * n - 2 - i : i : i < 0 ? 0 : i >= n ? n - 1 : i;
  const gains = (n: number) => Float64Array.from({ length: n }, (_, i) => { const f = (i < (n + 1) >> 1 ? i : i - n) / n; return Math.exp(-2 * (Math.PI * s) ** 2 * f * f) / n; });
  const line = (F: Transform, g: Float64Array, re: Float64Array, im: Float64Array) => { F.run(re, im); for (let i = 0; i < g.length; i++) { re[i]! *= g[i]!; im[i]! *= -g[i]!; } F.run(re, im); };
  const F = Fft.of(W), g = gains(W), re = new Float64Array(W), im = new Float64Array(W), mid = new Float64Array(w * h);
  for (let j = 0; j < h; j += 2) {
    const k = Math.min(j + 1, h - 1);
    for (let i = 0; i < W; i++) { const x = at(i - p, w); re[i] = a[j * w + x]!; im[i] = a[k * w + x]!; }
    line(F, g, re, im);
    for (let i = 0; i < w; i++) { mid[j * w + i] = re[i + p]!; if (k > j) mid[k * w + i] = -im[i + p]!; }
  }
  const G = Fft.of(H), q = gains(H), cr = new Float64Array(H), ci = new Float64Array(H);
  for (let i = 0; i < w; i += 2) {
    const k = Math.min(i + 1, w - 1);
    for (let j = 0; j < H; j++) { const y = at(j - p, h) * w; cr[j] = mid[y + i]!; ci[j] = mid[y + k]!; }
    line(G, q, cr, ci);
    for (let j = 0; j < h; j++) { out[j * w + i] = cr[j + p]!; if (k > i) out[j * w + k] = -ci[j + p]!; }
  }
  return out;
}
export function counts(a: Arr, per: number, seed: number): Float64Array { const g = new Generator(seed); return Float64Array.from(a, x => g.poisson(Math.max(x, 0) * per) / per); }

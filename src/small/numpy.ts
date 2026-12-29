/**
 * What the old makers of the small world took from NumPy (cloud/inner-zoom), so that they could come over line by line and give the same numbers:
 * its generator with counts and bell curve, gradients, percentiles, interpolation, and the blur by Fourier of dense.py. Pictures are rows of doubles, top row first.
 * tests/unit/small holds each against the old program.
 */

// ---- PCG64 with NumPy's seeding. 128-bit numbers as four words of 32 bits, lowest first.
const lo = (a: number, b: number) => Math.imul(a, b) >>> 0;
function hi(a: number, b: number): number {
  const al = a & 0xffff, ah = a >>> 16, bl = b & 0xffff, bh = b >>> 16, m = ah * bl + ((al * bl) >>> 16), n = al * bh + (m % 65536);
  return ah * bh + Math.floor(m / 65536) + Math.floor(n / 65536);
}
const M0 = 0x9fccf645, M1 = 0x4385df64, M2 = 0x1fc65da4, M3 = 0x2360ed05;
/** SeedSequence of one small seed, or of a list of up to four, as eight words. */
function seeds(seed: number | readonly number[]): Uint32Array {
  const given = typeof seed === 'number' ? [seed] : seed;
  const pool = new Uint32Array(4); let h = 0x43b0d7e5;
  const hashed = (v: number) => { v = (v ^ h) >>> 0; h = lo(h, 0x931e8875); v = lo(v, h); return (v ^ (v >>> 16)) >>> 0; };
  const mixed = (x: number, y: number) => { const r = (lo(0xca01f9dd, x) - lo(0x4973f715, y)) >>> 0; return (r ^ (r >>> 16)) >>> 0; };
  for (let i = 0; i < 4; i++) pool[i] = hashed(given[i] ?? 0);
  for (let s = 0; s < 4; s++) for (let d = 0; d < 4; d++) if (s !== d) pool[d] = mixed(pool[d]!, hashed(pool[s]!));
  const out = new Uint32Array(8); let g = 0x8b51f9dd;
  for (let i = 0; i < 8; i++) { let v = (pool[i % 4]! ^ g) >>> 0; g = lo(g, 0x58f38ded); v = lo(v, g); out[i] = v ^ (v >>> 16); }
  return out;
}
/** Of the bell curve by the ziggurat of 256 steps. */
const ZIG = (() => {
  const m = 2 ** 52, r = 3.6541528853610087963519472518, v = 0.00492867323399, k = new Float64Array(256), w = new Float64Array(256), f = new Float64Array(256);
  let dn = r, tn = r; const q = v / Math.exp(-0.5 * dn * dn);
  k[0] = Math.floor(dn / q * m); k[1] = 0; w[0] = q / m; w[255] = dn / m; f[0] = 1; f[255] = Math.exp(-0.5 * dn * dn);
  for (let i = 254; i >= 1; i--) { dn = Math.sqrt(-2 * Math.log(v / dn + Math.exp(-0.5 * dn * dn))); k[i + 1] = Math.floor(dn / tn * m); tn = dn; f[i] = Math.exp(-0.5 * dn * dn); w[i] = dn / m; }
  return { r, k, w, f };
})();
const GAMMA = [8.333333333333333e-02, -2.777777777777778e-03, 7.936507936507937e-04, -5.952380952380952e-04, 8.417508417508418e-04, -1.917526917526918e-03, 6.410256410256410e-03, -2.955065359477124e-02, 1.796443723688307e-01, -1.39243221690590e+00];
function logGamma(x: number): number {
  let n = 0, x0 = x;
  if (x === 1 || x === 2) return 0;
  if (x < 7) { n = Math.trunc(7 - x); x0 = x + n; }
  const x2 = 1 / x0 * (1 / x0); let g = GAMMA[9]!;
  for (let k = 8; k >= 0; k--) g = g * x2 + GAMMA[k]!;
  let l = g / x0 + 0.5 * 1.8378770664093453 + (x0 - 0.5) * Math.log(x0) - x0;
  if (x < 7) for (let k = 1; k <= n; k++) { l -= Math.log(x0 - 1); x0 -= 1; }
  return l;
}
export class Generator {
  private s0 = 0; private s1 = 0; private s2 = 0; private s3 = 0; private i0: number; private i1: number; private i2: number; private i3: number;
  /** The last draw, 64 bits. */
  private h = 0; private l = 0;
  /** The unused half of a draw of 32 bits. */
  private half: number | null = null;
  constructor(seed: number | readonly number[]) {
    const w = seeds(seed), [a, b, c, d] = [w[2]!, w[3]!, w[0]!, w[1]!], [e, f, g, i] = [w[6]!, w[7]!, w[4]!, w[5]!];
    this.i0 = (e << 1 | 1) >>> 0; this.i1 = (f << 1 | e >>> 31) >>> 0; this.i2 = (g << 1 | f >>> 31) >>> 0; this.i3 = (i << 1 | g >>> 31) >>> 0;
    this.step(); this.more(a, b, c, d); this.step();
  }
  private more(a: number, b: number, c: number, d: number): void {
    let t = this.s0 + a; this.s0 = t >>> 0; t = this.s1 + b + (t > 0xffffffff ? 1 : 0); this.s1 = t >>> 0; t = this.s2 + c + (t > 0xffffffff ? 1 : 0); this.s2 = t >>> 0; this.s3 = (this.s3 + d + (t > 0xffffffff ? 1 : 0)) >>> 0;
  }
  private step(): void {
    const { s0: a, s1: b, s2: c, s3: d } = this;
    let t = hi(a, M0) + lo(a, M1); let u = Math.floor(t / 4294967296); t = (t >>> 0) + lo(b, M0); u += Math.floor(t / 4294967296);
    const r1 = t >>> 0; t = u + hi(a, M1) + hi(b, M0) + lo(a, M2) + lo(b, M1) + lo(c, M0); u = Math.floor(t / 4294967296); const r2 = t >>> 0;
    const r3 = (u + hi(a, M2) + hi(b, M1) + hi(c, M0) + lo(a, M3) + lo(b, M2) + lo(c, M1) + lo(d, M0)) % 4294967296;
    this.s0 = lo(a, M0); this.s1 = r1; this.s2 = r2; this.s3 = r3 >>> 0;
    this.more(this.i0, this.i1, this.i2, this.i3);
  }
  private next(): void {
    this.step();
    const h = (this.s3 ^ this.s1) >>> 0, l = (this.s2 ^ this.s0) >>> 0; let n = this.s3 >>> 26, a = h, b = l;
    if (n >= 32) { a = l; b = h; n -= 32; }
    if (n) { this.h = (a >>> n | b << 32 - n) >>> 0; this.l = (b >>> n | a << 32 - n) >>> 0; } else { this.h = a; this.l = b; }
  }
  /** 0 to 1. */
  random(): number { this.next(); return (this.h * 2097152 + (this.l >>> 11)) / 9007199254740992; }
  private word(): number { if (this.half !== null) { const w = this.half; this.half = null; return w; } this.next(); this.half = this.h; return this.l; }
  /** A whole number under n (n up to 2^32 - 1), by Lemire's rule as NumPy's `integers`. */
  integer(n: number): number { let w = this.word(), low = lo(w, n); if (low < n) for (const least = (4294967296 - n) % n; low < least;) { w = this.word(); low = lo(w, n); } return hi(w, n); }
  gauss(): number {
    for (;;) {
      this.next();
      const i = this.l & 255, minus = this.l >>> 8 & 1, low = (this.l >>> 9 | (this.h & 0x1ff) << 23) >>> 0;
      // Bits 9 to 60 of the draw.
      const m = (this.h >>> 9 & 0xfffff) * 4294967296 + low;
      const x = (minus ? -m : m) * ZIG.w[i]!;
      if (m < ZIG.k[i]!) return x;
      if (i === 0) for (;;) { const xx = -0.27366123732975827203338247596 * Math.log1p(-this.random()), yy = -Math.log1p(-this.random()); if (yy + yy > xx * xx) return Math.floor(m / 256) % 2 ? -(ZIG.r + xx) : ZIG.r + xx; }
      if ((ZIG.f[i - 1]! - ZIG.f[i]!) * this.random() + ZIG.f[i]! < Math.exp(-0.5 * x * x)) return x;
    }
  }
  poisson(lam: number): number {
    if (lam >= 10) {
      const s = Math.sqrt(lam), L = Math.log(lam), b = 0.931 + 2.53 * s, a = -0.059 + 0.02483 * b, inv = 1.1239 + 1.1328 / (b - 3.4), vr = 0.9277 - 3.6224 / (b - 2);
      for (;;) {
        const U = this.random() - 0.5, V = this.random(), us = 0.5 - Math.abs(U), k = Math.floor((2 * a / us + b) * U + lam + 0.43);
        if (us >= 0.07 && V <= vr) return k;
        if (k < 0 || us < 0.013 && V > us) continue;
        if (Math.log(V) + Math.log(inv) - Math.log(a / (us * us) + b) <= -lam + k * L - logGamma(k + 1)) return k;
      }
    }
    if (lam === 0) return 0;
    const e = Math.exp(-lam); let x = 0, p = 1;
    for (;;) { p *= this.random(); if (p > e) x++; else return x; }
  }
}

// ---- arrays
export type Arr = Float64Array | Float32Array;
/** Slopes by neighbours, one-sided at the edges: down the rows, along the rows. */
export function gradient(a: Arr, w: number, h: number, px = 1): [down: Float64Array, along: Float64Array] {
  const y = new Float64Array(w * h), x = new Float64Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0, o = j * w; i < w; i++, o++) {
    x[o] = i === 0 ? (a[o + 1]! - a[o]!) / px : i === w - 1 ? (a[o]! - a[o - 1]!) / px : (a[o + 1]! - a[o - 1]!) / (2 * px);
    y[o] = j === 0 ? (a[o + w]! - a[o]!) / px : j === h - 1 ? (a[o]! - a[o - w]!) / px : (a[o + w]! - a[o - w]!) / (2 * px);
  }
  return [y, x];
}
/** Several at once, of one list. */
export function percentiles(a: Arr, qs: readonly number[]): number[] {
  const s = Float64Array.from(a).sort(), n = s.length;
  return qs.map(q => { const t = (n - 1) * q / 100, i = Math.min(Math.floor(t), n - 1), u = t - i, p = s[i]!, r = s[Math.min(i + 1, n - 1)]!; return u >= 0.5 ? r - (r - p) * (1 - u) : p + (r - p) * u; });
}
export const linspace = (a: number, b: number, n: number): Float64Array => Float64Array.from({ length: n }, (_, i) => i === n - 1 && n > 1 ? b : a + i * ((b - a) / Math.max(n - 1, 1)));
/** Straight lines between points of rising x; the end values outside, or `right` past the last. */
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
export const sq = (x: number): number => x * x;

// ---- Fourier
const pr = new Float64Array(12), pi = new Float64Array(12), mr = new Float64Array(12), mi = new Float64Array(12);
/** Transform of one length: by its prime factors where none is over 23, else by Bluestein's chirp. In place, on pairs of lists. */
class Fft {
  private static readonly had = new Map<number, Fft>();
  static of(n: number): Fft { let f = this.had.get(n); if (!f) { if (this.had.size > 24) this.had.clear(); this.had.set(n, f = new Fft(n)); } return f; }
  private readonly c: Float64Array; private readonly s: Float64Array; private readonly factors: number[] = [];
  private readonly tr: Float64Array; private readonly ti: Float64Array;
  private readonly chirp?: { m: number; f: Fft; wr: Float64Array; wi: Float64Array; br: Float64Array; bi: Float64Array; ar: Float64Array; ai: Float64Array };
  private constructor(readonly n: number) {
    let r = n; for (const p of [4, 2, 3, 5, 7, 11, 13, 17, 19, 23]) while (r % p === 0) { this.factors.push(p); r /= p; }
    this.c = new Float64Array(n); this.s = new Float64Array(n); this.tr = new Float64Array(n); this.ti = new Float64Array(n);
    for (let i = 0; i < n; i++) { this.c[i] = Math.cos(2 * Math.PI * i / n); this.s[i] = -Math.sin(2 * Math.PI * i / n); }
    if (r > 1) {
      let m = 1; while (m < 2 * n - 1) m *= 2;
      const f = Fft.of(m), wr = new Float64Array(n), wi = new Float64Array(n), br = new Float64Array(m), bi = new Float64Array(m);
      for (let i = 0; i < n; i++) { const a = Math.PI * (i * i % (2 * n)) / n; wr[i] = Math.cos(a); wi[i] = -Math.sin(a); br[i] = wr[i]!; bi[i] = -wi[i]!; if (i) { br[m - i] = br[i]!; bi[m - i] = bi[i]!; } }
      f.run(br, bi); this.chirp = { m, f, wr, wi, br, bi, ar: new Float64Array(m), ai: new Float64Array(m) };
    }
  }
  run(re: Float64Array, im: Float64Array): void {
    const n = this.n, ch = this.chirp;
    if (ch) {
      const { m, f, wr, wi, br, bi, ar, ai } = ch; ar.fill(0); ai.fill(0);
      for (let i = 0; i < n; i++) { ar[i] = re[i]! * wr[i]! - im[i]! * wi[i]!; ai[i] = re[i]! * wi[i]! + im[i]! * wr[i]!; }
      f.run(ar, ai);
      for (let i = 0; i < m; i++) { const x = ar[i]! * br[i]! - ai[i]! * bi[i]!, y = ar[i]! * bi[i]! + ai[i]! * br[i]!; ar[i] = x; ai[i] = -y; }
      f.run(ar, ai);
      for (let i = 0; i < n; i++) { const x = ar[i]! / m, y = -ai[i]! / m; re[i] = x * wr[i]! - y * wi[i]!; im[i] = x * wi[i]! + y * wr[i]!; }
      return;
    }
    // Stockham's order: from list to list, no shuffling.
    let ar = re, ai = im, br = this.tr, bi = this.ti, l = n, s = 1; const c = this.c, w = this.s;
    for (const p of this.factors) {
      const m = l / p;
      for (let k = 0; k < m; k++) {
        const t = k * s;
        for (let q = 0; q < s; q++) {
          const i = q + s * k, o = q + s * p * k;
          if (p === 2) {
            const x = ar[i]!, y = ai[i]!, u = ar[i + s * m]!, v = ai[i + s * m]!, dx = x - u, dy = y - v;
            br[o] = x + u; bi[o] = y + v; br[o + s] = dx * c[t]! - dy * w[t]!; bi[o + s] = dx * w[t]! + dy * c[t]!;
          } else if (p === 4) {
            const x0 = ar[i]!, y0 = ai[i]!, x1 = ar[i + s * m]!, y1 = ai[i + s * m]!, x2 = ar[i + 2 * s * m]!, y2 = ai[i + 2 * s * m]!, x3 = ar[i + 3 * s * m]!, y3 = ai[i + 3 * s * m]!;
            const a = x0 + x2, b = y0 + y2, d = x0 - x2, e = y0 - y2, f = x1 + x3, g = y1 + y3, h = y1 - y3, j = x3 - x1;
            br[o] = a + f; bi[o] = b + g;
            let x = d + h, y = e + j; br[o + s] = x * c[t]! - y * w[t]!; bi[o + s] = x * w[t]! + y * c[t]!;
            x = a - f; y = b - g; br[o + 2 * s] = x * c[2 * t]! - y * w[2 * t]!; bi[o + 2 * s] = x * w[2 * t]! + y * c[2 * t]!;
            x = d - h; y = e - j; br[o + 3 * s] = x * c[3 * t]! - y * w[3 * t]!; bi[o + 3 * s] = x * w[3 * t]! + y * c[3 * t]!;
          } else {
            // An odd factor: terms j and p - j share a cosine and a sine.
            const half = p >> 1, x0 = ar[i]!, y0 = ai[i]!; let x = x0, y = y0;
            for (let j = 1; j <= half; j++) { const a = i + j * s * m, b = i + (p - j) * s * m; pr[j] = ar[a]! + ar[b]!; pi[j] = ai[a]! + ai[b]!; mr[j] = ar[a]! - ar[b]!; mi[j] = ai[a]! - ai[b]!; x += pr[j]!; y += pi[j]!; }
            br[o] = x; bi[o] = y;
            for (let r = 1; r <= half; r++) {
              let ax = x0, ay = y0, bx = 0, by = 0;
              for (let j = 1, z = r; j <= half; j++, z = z + r >= p ? z + r - p : z + r) { const e = c[z * (n / p)]!, f = w[z * (n / p)]!; ax += pr[j]! * e; ay += pi[j]! * e; bx -= mi[j]! * f; by += mr[j]! * f; }
              const u = r * t, v = (p - r) * t; x = ax + bx; y = ay + by; br[o + r * s] = x * c[u]! - y * w[u]!; bi[o + r * s] = x * w[u]! + y * c[u]!;
              x = ax - bx; y = ay - by; br[o + (p - r) * s] = x * c[v]! - y * w[v]!; bi[o + (p - r) * s] = x * w[v]! + y * c[v]!;
            }
          }
        }
      }
      [ar, br] = [br, ar]; [ai, bi] = [bi, ai]; l = m; s *= p;
    }
    if (ar !== re) { re.set(ar); im.set(ai); }
  }
}
/** A list of w by h times a factor by frequency that is alike both ways: `gain(fy, fx)`, in turns a pixel. */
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
/** dense.py, blur: a bell of `s` pixels, by Fourier, the picture carried on past its edges by its own mirror. */
export function blur(a: Arr, w: number, h: number, s: number): Float64Array {
  if (s <= 0.05) return Float64Array.from(a);
  const p = Math.trunc(Math.min(3 * s + 2, 200)), mirror = p < Math.min(h, w), W = w + 2 * p, H = h + 2 * p, out = new Float64Array(w * h);
  const at = (i: number, n: number) => mirror ? i < 0 ? -i : i >= n ? 2 * n - 2 - i : i : i < 0 ? 0 : i >= n ? n - 1 : i;
  const gains = (n: number) => Float64Array.from({ length: n }, (_, i) => { const f = (i < (n + 1) >> 1 ? i : i - n) / n; return Math.exp(-2 * (Math.PI * s) ** 2 * f * f) / n; });
  // Along and down one after the other, two lines at a time: one as the real part, one as the other.
  const line = (F: Fft, g: Float64Array, re: Float64Array, im: Float64Array) => { F.run(re, im); for (let i = 0; i < g.length; i++) { re[i]! *= g[i]!; im[i]! *= -g[i]!; } F.run(re, im); };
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
/** Counting noise: `a` is a mean signal about 1, `per` the counts a pixel at 1. */
export function counts(a: Arr, per: number, seed: number): Float64Array { const g = new Generator(seed); return Float64Array.from(a, x => g.poisson(Math.max(x, 0) * per) / per); }

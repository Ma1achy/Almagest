// source: cloud/inner-zoom, mixed-radix Stockham and Bluestein transforms.
import { broken } from '../../result';
import { turn } from '../det';
import { fft1, radixTwoLength } from './fft';

export interface Transform {
  run(re: Float64Array, im: Float64Array): void;
}

const binary: Transform = { run: (re, im) => fft1(re, im, -1) };

const pr = new Float64Array(12), pi = new Float64Array(12), mr = new Float64Array(12), mi = new Float64Array(12);
export class Fft {
  private static readonly had = new Map<number, Fft>();
  static of(n: number): Transform {
    if (radixTwoLength(n)) return binary;
    const cached = this.had.get(n);
    if (cached) return cached;
    if (this.had.size > 24) this.had.clear();
    const plan = new Fft(n);
    this.had.set(n, plan);
    return plan;
  }
  private readonly c: Float64Array; private readonly s: Float64Array; private readonly factors: number[] = [];
  private readonly tr: Float64Array; private readonly ti: Float64Array;
  private readonly chirp?: { m: number; f: Transform; wr: Float64Array; wi: Float64Array; br: Float64Array; bi: Float64Array; ar: Float64Array; ai: Float64Array };
  private constructor(readonly n: number) {
    if (!Number.isSafeInteger(n) || n < 1) broken('FFT length must be a positive integer');
    let r = n; for (const p of [4, 2, 3, 5, 7, 11, 13, 17, 19, 23]) while (r % p === 0) { this.factors.push(p); r /= p; }
    this.c = new Float64Array(n); this.s = new Float64Array(n); this.tr = new Float64Array(n); this.ti = new Float64Array(n);
    const root = { s: 0, c: 0 };
    for (let i = 0; i < n; i++) { turn(i / n, root); this.c[i] = root.c; this.s[i] = -root.s; }
    if (r > 1) {
      let m = 1; while (m < 2 * n - 1) m *= 2;
      const f = Fft.of(m), wr = new Float64Array(n), wi = new Float64Array(n), br = new Float64Array(m), bi = new Float64Array(m);
      for (let i = 0; i < n; i++) { turn((i * i % (2 * n)) / (2 * n), root); wr[i] = root.c; wi[i] = -root.s; br[i] = wr[i]!; bi[i] = -wi[i]!; if (i) { br[m - i] = br[i]!; bi[m - i] = bi[i]!; } }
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

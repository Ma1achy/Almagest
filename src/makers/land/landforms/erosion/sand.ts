// Blown sand on a map: wind drag over the relief, flux that needs a length to catch up, still air behind crests, slipping lee sides.
// Method: the continuum dune model of Sauermann, Kroy, Herrmann, Andreotti and others, written here from its equations.
// The grid is periodic. Units: metres; time in "turns", where the saturated flux on flat sand is 1 m2 per turn.
import { Rand } from '../../planet-surfaces/core.ts';
import { Fft2 } from '../fft.ts';

export interface Wind { /** direction it blows to, radians from +x */ to: number; /** share of the time */ share: number; /** relative strength */ force?: number }
export interface SandSpec {
  n: number; dx: number; winds: Wind[];
  /** saturation length, m. */ ls: number;
  /** threshold drag over mean drag. */ threshold: number;
  /** turns between changes of wind. */ spell: number;
  /** tangent of the angle of rest. */ rest: number;
  /** plants: thickness of yearly burial they stand, m per turn; 0 for none. */ plants?: number;
}
export const A = 3.2, B = 1.4;                       // in and out of phase drag response over a rough bed (PRIOR; Fourriere 2010, Claudin 2013)
const DROP = 0.25;                                   // steepest fall of the bubble's upper edge, about 14 degrees
export class Sand {
  s: SandSpec; n: number; h: Float32Array; base: Float32Array; env: Float32Array; tx: Float32Array; ty: Float32Array; q: Float32Array; veg: Float32Array; f: Fft2; re: Float32Array; im: Float32Array; carry: Float32Array[]; turn = 0; steps = 0; spells = 0; w = 0; dirty = 0; dep: Float32Array;
  /** h: sand thickness; base: hard ground under it. */
  constructor(s: SandSpec, h?: Float32Array, base?: Float32Array) {
    this.s = s; const n = this.n = s.n, N = n * n, z = () => new Float32Array(N);
    this.h = h ?? z(); this.base = base ?? z(); this.env = z(); this.tx = z(); this.ty = z(); this.q = z(); this.veg = z(); this.dep = z(); this.f = new Fft2(n); this.re = z(); this.im = z(); this.carry = s.winds.map(() => new Float32Array(n).fill(s.plants ? 0 : 0.5));
  }
  /** Upper edge of the air stream: the ground, and behind crests a smooth lid that falls at most DROP. */
  lid(to: number): void {
    const n = this.n, m = n - 1, { a, b, sx, ds, along } = lane(to, this.s.dx), E = this.env, h = this.h, base = this.base, z = new Float32Array(n), p = new Float32Array(n), z2 = new Float32Array(n), p2 = new Float32Array(n), bend = DROP / (this.s.ls * 6 + 12 * this.s.dx);
    let i = sx > 0 ? 0 : m; z.fill(-1e9);
    for (let k = 0; k < n + (n >> 2); k++, i = (i + sx) & m) {
      for (let j = 0; j < n; j++) {
        const u = (j - a) & m, v = (j - a - 1) & m, o = along ? j * n + i : i * n + j, g = h[o]! + base[o]!;
        const Z = z[u]! * (1 - b) + z[v]! * b, P = Math.max(-DROP, Math.min(0.02, p[u]! * (1 - b) + p[v]! * b) - bend * ds), lidz = Z + P * ds;
        if (g >= lidz - 1e-6 || Z < -1e8) { p2[j] = Z < -1e8 ? 0 : (g - Z) / ds; z2[j] = g; } else { z2[j] = lidz; p2[j] = P; }
        E[o] = z2[j]!;
      }
      z.set(z2); p.set(p2);
    }
  }
  /** Drag over the lid: 1 on flat ground. */
  drag(to: number): void {
    const n = this.n, N = n * n, re = this.re, im = this.im, c = Math.cos(to), s = Math.sin(to), K = 2 * Math.PI / (n * this.s.dx);
    re.set(this.env); im.fill(0); this.f.run(re, im, false);
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      const o = a * n + b, kx = (a < n / 2 ? a : a - n) * K, ky = (b < n / 2 ? b : b - n) * K, k = Math.hypot(kx, ky); if (!k || a === n / 2 || b === n / 2) { re[o] = im[o] = 0; continue; }
      const l = kx * c + ky * s, t = ky * c - kx * s, R = re[o]!, I = im[o]!, damp = Math.exp(-0.35 * (k * this.s.dx) ** 2), f1 = damp * A * l * l / k, f2 = damp * B * l, g = damp * A * l * t / k, px = f1 * R - f2 * I, py = f1 * I + f2 * R, qx = g * R, qy = g * I;
      re[o] = px - qy; im[o] = py + qx;                                     // two real fields in one transform
    }
    this.f.run(re, im, true); this.tx.set(re); this.ty.set(im); void N;
  }
  step(dt: number): void {
    const S = this.s, n = this.n, m = n - 1, h = this.h, base = this.base, W = S.winds[this.w]!, F = (W.force ?? 1);
    if (this.dirty-- <= 0) { this.lid(W.to); this.drag(W.to); this.dirty = this.s.dx < this.s.ls * 0.6 ? 0 : 1; }
    const { a, b, sx, ds, along } = lane(W.to, S.dx), q = this.q, tx = this.tx, E = this.env, cut = Math.exp(-ds / S.ls), th = S.threshold, veg = this.veg, live = !!S.plants, cr = this.carry[this.w]!, q1 = new Float32Array(n);
    let i = sx > 0 ? 0 : m; const per = dt / ds, dep = this.dep;
    for (let k = 0; k < n; k++, i = (i + sx) & m) {
      for (let j = 0; j < n; j++) {
        const u = (j - a) & m, v = (j - a - 1) & m, o = along ? j * n + i : i * n + j, inn = cr[u]! * (1 - b) + cr[v]! * b, lee = E[o]! - h[o]! - base[o]!;
        let t = lee > 0.05 * S.dx ? 0 : Math.max(0, 1 + tx[o]!); if (live) t /= 1 + 16 * veg[o]!;
        const qs = t > th ? F * (t - th) / (1 - th) * Math.sqrt(t) : 0; let out = qs + (inn - qs) * cut; if (out < 0) out = 0;
        const room = h[o]! / per; if (out - inn > room) out = inn + room;
        q1[j] = out; q[o] = out; const d = (inn - out) * per; h[o] = Math.max(0, h[o]! + d); if (live) dep[o] = d / dt;
      }
      cr.set(q1);
    }
    this.side(dt, W.to, along); this.slip(3);
    if (live) { const g = S.plants!; for (let o = 0; o < h.length; o++) { const v = veg[o]!, d = Math.abs(dep[o]!) / g; veg[o] = Math.min(1, Math.max(0, v + dt * g / 1.2 * ((1 - v) * (h[o]! < 0.05 ? 0.5 : 1) * 1.0 - 1.0 * d))); } }
    this.turn += dt; this.steps++;
    if (S.winds.length > 1 && this.turn >= this.spells) { this.w = (this.w + 1) % S.winds.length; this.spells = this.turn + S.spell * S.winds[this.w]!.share * S.winds.length; this.dirty = 0; }
  }
  /** Flux across the wind (drag turned by the relief) and down the slope. Explicit, conserves sand. */
  private side(dt: number, to: number, along: boolean): void {
    const n = this.n, m = n - 1, h = this.h, base = this.base, q = this.q, ty = this.ty, c = Math.cos(to), s = Math.sin(to), dx = this.s.dx, k = Math.min(dt / dx, 0.2 * dx), f = this.re, g = this.im; void along;
    const D = 0.6, DM = 0.16 * dx / k, lim = 0.12 * dx / k;                                      // downslope share of the flux
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const o = y * n + x, r = y * n + ((x + 1) & m), u = ((y + 1) & m) * n + x, z = h[o]! + base[o]!, qa = 0.5 * (q[o]! + q[r]!), qb = 0.5 * (q[o]! + q[u]!);
      let p = -s * qa * clamp1(0.5 * (ty[o]! + ty[r]!)) - Math.min(D * qa, DM) * (h[r]! + base[r]! - z) / dx, w = c * qb * clamp1(0.5 * (ty[o]! + ty[u]!)) - Math.min(D * qb, DM) * (h[u]! + base[u]! - z) / dx;
      p = Math.max(-Math.min(lim, 0.24 * h[r]! / k), Math.min(Math.min(lim, 0.24 * h[o]! / k), p)); w = Math.max(-Math.min(lim, 0.24 * h[u]! / k), Math.min(Math.min(lim, 0.24 * h[o]! / k), w)); f[o] = p; g[o] = w;
    }
    if (dx < 6) for (let o = 0; o < h.length; o++) {                         // creep smooths what is finer than the model can carry
      const y = o / n | 0, r = y * n + ((o - y * n + 1) & m), u = ((y + 1) & m) * n + o - y * n, z = h[o]! + base[o]!, a = h[r]! + base[r]! - z, b = h[u]! + base[u]! - z; if (h[o]! > 0.05 && h[r]! > 0.05 && Math.abs(a) < 0.5 * dx) f[o]! -= 0.05 / k * a; if (h[o]! > 0.05 && h[u]! > 0.05 && Math.abs(b) < 0.5 * dx) g[o]! -= 0.05 / k * b;
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = y * n + x; h[o]! += k * (f[y * n + ((x - 1) & m)]! - f[o]! + g[((y - 1) & m) * n + x]! - g[o]!); }
  }
  /** Avalanches: sand steeper than the angle of rest slides to its lower neighbours. */
  slip(rounds: number): number {
    const n = this.n, m = n - 1, h = this.h, base = this.base, dx = this.s.dx, T = this.s.rest, near = [1, 0, 0, 1, -1, 0, 0, -1, 1, 1, -1, 1, -1, -1, 1, -1]; let moved = 0; const d = new Float64Array(8);
    for (let r = 0; r < rounds; r++) for (let yy = 0; yy < n; yy++) for (let xx = 0; xx < n; xx++) {
      const y = r & 1 ? m - yy : yy, x = r & 1 ? m - xx : xx, o = y * n + x, H = h[o]!; if (H <= 0.001) continue; const z = H + base[o]!; let sum = 0, top = 0;
      for (let k = 0; k < 8; k++) { const p = ((y + near[2 * k + 1]!) & m) * n + ((x + near[2 * k]!) & m), l = k < 4 ? dx : dx * Math.SQRT2, e = z - h[p]! - base[p]! - T * l; d[k] = e > 0 ? e : 0; if (e > 0) { sum += e; if (e > top) top = e; } }
      if (!sum) continue; const go = Math.min(H, 0.4 * top); moved += go; h[o] = H - go; for (let k = 0; k < 8; k++) if (d[k]! > 0) h[((y + near[2 * k + 1]!) & m) * n + ((x + near[2 * k]!) & m)]! += go * d[k]! / sum;
    }
    return moved;
  }
  run(turns: number, dt = Math.min(0.9 * this.s.ls, 0.8 * this.s.dx)): void { const e = this.turn + turns; const v = total(this.h); while (this.turn < e) this.step(dt); const k = v / total(this.h); for (let i = 0; i < this.h.length; i++) this.h[i]! *= k; }
  /** The same ground on a grid twice as fine. */
  finer(ls = this.s.ls / 2, spell = this.s.spell): Sand {
    const g = new Sand({ ...this.s, n: 2 * this.n, dx: this.s.dx / 2, ls, spell }, double(this.h, this.n), double(this.base, this.n)); g.veg = double(this.veg, this.n); g.w = this.w; return g;
  }
}
const clamp1 = (x: number) => (x < -1 ? -1 : x > 1 ? 1 : x);
export const total = (a: Float32Array) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]!; return s; };
/** Twice the samples on a periodic grid: cubic, never below 0 where the source is not. */
export function double(h: Float32Array, n: number): Float32Array {
  const M = 2 * n, t = new Float32Array(M * n), o = new Float32Array(M * M), m = n - 1, c = (a: number, b: number, d: number, e: number) => { const v = (9 * (b + d) - a - e) / 16; return b >= 0 && d >= 0 && v < 0 ? 0 : v; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const g = (i: number) => h[y * n + (i & m)]!; t[y * M + 2 * x] = g(x); t[y * M + 2 * x + 1] = c(g(x - 1), g(x), g(x + 1), g(x + 2)); }
  for (let y = 0; y < n; y++) for (let x = 0; x < M; x++) { const g = (i: number) => t[(i & m) * M + x]!; o[2 * y * M + x] = g(y); o[(2 * y + 1) * M + x] = c(g(y - 1), g(y), g(y + 1), g(y + 2)); }
  return o;
}
/** Walk down the wind one row at a time along the nearer axis; the start of each step falls between lanes a and a + 1 upwind. */
function lane(to: number, dx: number) {
  const c = Math.cos(to), s = Math.sin(to), along = Math.abs(c) >= Math.abs(s), u = along ? c : s, v = along ? s : c, sl = v / Math.abs(u), a = Math.floor(sl); return { a, b: sl - a, sx: u > 0 ? 1 : -1, ds: dx / Math.abs(u), along };
}
/** Uneven sand to start from: mean thickness, and heaps of a few sizes. */
export function scatter(n: number, mean: number, rough: number, seed: number, blur = 3): Float32Array {
  const r = new Rand(seed), h = new Float32Array(n * n), m = n - 1; for (let i = 0; i < h.length; i++) h[i] = r.n(); const t = new Float32Array(n * n);
  for (let k = 0; k < blur; k++) { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) t[y * n + x] = (h[y * n + ((x - 1) & m)]! + h[y * n + x]! + h[y * n + ((x + 1) & m)]!) / 3; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = (t[((y - 1) & m) * n + x]! + t[y * n + x]! + t[((y + 1) & m) * n + x]!) / 3; }
  let v = 0; for (const x of h) v += x * x; v = Math.sqrt(v / h.length); for (let i = 0; i < h.length; i++) h[i] = Math.max(0, mean + rough * h[i]! / v); return h;
}
/** Separate heaps on bare ground: `count` cosine mounds, heights spread about `tall`, each as wide as it needs to be a dune. */
export function heaps(n: number, dx: number, count: number, tall: number, seed: number): Float32Array {
  const r = new Rand(seed), h = new Float32Array(n * n), m = n - 1;
  for (let k = 0; k < count; k++) { const x = r.u() * n, y = r.u() * n, t = tall * Math.exp(0.35 * r.n()), w = 6 * t / dx * (0.8 + 0.4 * r.u()), v = w * (1 + 0.5 * r.u()), W = Math.ceil(Math.max(w, v)); for (let j = -W; j <= W; j++) for (let i = -W; i <= W; i++) { const q = Math.hypot(i / w, j / v); if (q < 1) h[((Math.floor(y) + j) & m) * n + ((Math.floor(x) + i) & m)]! += t * 0.5 * (1 + Math.cos(Math.PI * q)); } }
  return h;
}

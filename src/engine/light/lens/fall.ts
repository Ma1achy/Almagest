/**
 * Falling into a hole, spinning or not: the eye's path and the axes it carries, regular through the horizon, and the light it sees there. Ported line by line from the relativity study's hole.py
 * (docs/ports/port-lensing.md). G = c = M = 1. The eye: Kerr-Schild coordinates, g = eta + f l l; place, velocity and three axes are carried together, so the sky never jumps. The light, backwards from the eye: `lookFall`,
 * whose twin on the chip is hole_view of engine/light/lens/shaders/observer.wgsl; that one is handed the rows of `fallRows`, worked out here in 64 bits, and never evaluates a metric.
 */
import type { V3 } from './path';
type V4 = [number, number, number, number];
/** Place, velocity, then the axes outward, southward and round with the spin: 5 times (t, x, y, z). */
export type Carried = V4[];
export const rPlus = (a: number) => 1 + Math.sqrt(1 - a * a);
export const rMinus = (a: number) => 1 - Math.sqrt(1 - a * a);

interface Ks { r: number; f: number; l: V4; df: V3; dl: V4[]; dr: V3 }
export function kerrSchild(x: number, y: number, z: number, a: number): Ks {
  const b = x * x + y * y + z * z - a * a, q = Math.sqrt(b * b + 4 * a * a * z * z), r2 = b >= 0 ? .5 * (b + q) : 2 * a * a * z * z / (q - b), r = Math.sqrt(r2), S = q, A = r2 + a * a;
  const dr: V3 = S > 0 ? [x * r / S, y * r / S, z * A / (r * S)] : [0, 0, 0], D = r2 * r2 + a * a * z * z, f = 2 * r2 * r / D, l: V4 = [1, (r * x + a * y) / A, (r * y - a * x) / A, z / r], df: V3 = [0, 0, 0], dl: V4[] = [];
  for (let i = 0; i < 3; i++) {
    const e = (j: number) => Number(i === j), d = dr[i]!, dD = 4 * r2 * r * d + 2 * a * a * z * e(2); df[i] = (6 * r2 * d - f * dD) / D;
    dl.push([0, (d * x + r * e(0) + a * e(1) - 2 * r * d * l[1]) / A, (d * y + r * e(1) - a * e(0) - 2 * r * d * l[2]) / A, e(2) / r - z * d / r2]);
  }
  return { r, f, l, df, dl, dr };
}
const ksAt = (s: Carried, a: number) => kerrSchild(s[0]![1], s[0]![2], s[0]![3], a), sum4 = (a: V4, b: V4) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
const dot = (v: V4, w: V4, f: number, l: V4) => -v[0] * w[0] + v[1] * w[1] + v[2] * w[2] + v[3] * w[3] + f * sum4(l, v) * sum4(l, w);
/** Change of all five along the path: each axis is carried by the connection. */
function carry(s: Carried, a: number): Carried {
  const { f, l, df, dl } = ksAt(s, a), u = s[1]!, lu = sum4(l, u); let udf = 0; const udl: V4 = [0, 0, 0, 0];
  for (let i = 0; i < 3; i++) { udf += u[i + 1]! * df[i]!; for (let m = 0; m < 4; m++) udl[m]! += u[i + 1]! * dl[i]![m]!; }
  const out: Carried = [[...u]];
  for (let k = 1; k < 5; k++) {
    const v = s[k]!, lv = sum4(l, v); let vdf = 0; const vdl: V4 = [0, 0, 0, 0], dlu = [0, 0, 0], dlv = [0, 0, 0];
    for (let i = 0; i < 3; i++) { vdf += v[i + 1]! * df[i]!; for (let m = 0; m < 4; m++) { const g = dl[i]![m]!; vdl[m]! += v[i + 1]! * g; dlu[i]! += g * u[m]!; dlv[i]! += g * v[m]!; } }
    const ud = sum4(udl, v), vd = sum4(vdl, u), G: V4 = [0, 0, 0, 0];
    for (let m = 0; m < 4; m++) {
      G[m] = .5 * (udf * l[m]! * lv + f * (udl[m]! * lv + l[m]! * ud) + vdf * l[m]! * lu + f * (vdl[m]! * lu + l[m]! * vd));
      if (m) { const i = m - 1; G[m]! -= .5 * (df[i]! * lu * lv + f * (dlu[i]! * lv + lu * dlv[i]!)); }
    }
    const L: V4 = [-l[0], l[1], l[2], l[3]], g = sum4(L, G); G[0] = -G[0]; out.push(G.map((x, m) => -(x - f * L[m]! * g)) as V4);
  }
  return out;
}
const mix = (s: Carried, k: Carried, h: number): Carried => s.map((v, i) => v.map((x, j) => x + h * k[i]![j]!) as V4);
/** Length 1 and right angles, to rounding. */
function tidy(s: Carried, a: number): Carried {
  const { f, l } = ksAt(s, a), n = Math.sqrt(-dot(s[1]!, s[1]!, f, l)); s[1] = s[1]!.map(x => x / n) as V4;
  for (let k = 2; k < 5; k++) {
    const off = (by: V4, c: number) => { s[k] = s[k]!.map((x, i) => x + c * by[i]!) as V4; }; off(s[1], dot(s[k]!, s[1], f, l)); for (let j = 2; j < k; j++) off(s[j]!, -dot(s[k]!, s[j]!, f, l));
    const m = Math.sqrt(dot(s[k]!, s[k]!, f, l)); s[k] = s[k]!.map(x => x / m) as V4;
  }
  return s;
}
/** A free eye at (r, theta) with this energy and turning per mass. */
export function fallStart(r: number, th: number, a: number, E = 1, L = 0): Carried {
  const c = Math.cos(th), s = Math.sin(th), Sg = r * r + a * a * c * c, D = r * r - 2 * r + a * a, P = E * (r * r + a * a) - a * L, K = (a * E * s - L / s) ** 2 + a * a * c * c, rr = -Math.sqrt(Math.max(P * P - D * (K + r * r), 0));
  const vd = a * (L - a * E * s * s) + (r * r + a * a) * (K + r * r) / (P - rr), pd = L / s ** 2 - a * E + a * (K + r * r) / (P - rr);
  // (r + i a) times what follows, at the azimuth 0
  const push = (rd: number, td: number, p: number, tk: number): V4 => { const re = c * td, im = s * p; return [tk, rd * s + r * re - a * im, r * im + a * re, rd * c - r * s * td]; };
  return tidy([[0, r * s, a * s, r * c], push(rr / Sg, 0, pd / Sg, (vd - rr) / Sg), push(1, 0, 0, 0), push(0, 1 / r, 0, 0), push(0, 0, 1 / (r * s), 0)], a);
}
/** Energy and turning of the round orbit in the plane of the spin. */
export function roundOrbit(r: number, a: number): { E: number; L: number } { const q = Math.sqrt(1 - 3 / r + 2 * a / r ** 1.5); return { E: (1 - 2 / r + a / r ** 1.5) / q, L: Math.sqrt(r) * (1 - 2 * a / r ** 1.5 + a * a / r ** 2) / q }; }
/** A whole fall, to be read at any time of its own clock or at any radius. */
export class Fall {
  readonly t: number[] = [0]; readonly s: Carried[]; readonly r: number[];
  constructor(from: Carried, readonly a: number, end: number, tmax = 1e9, eps = .02) {
    let s = from, t = 0; this.s = [s];
    for (let n = 0; n < 400000; n++) {
      const { r, dr } = ksAt(s, a), rd = dr[0] * s[1]![1] + dr[1] * s[1]![2] + dr[2] * s[1]![3], w = r * r + a * a * (s[0]![3] / r) ** 2; let h = eps * Math.min(w ** .75, w ** .5 / (Math.max(...s[1]!.map(Math.abs)) + 1e-9));
      if (r <= end * (1 + 1e-9) || t >= tmax * (1 - 1e-12)) break;
      if (t + h > tmax) h = tmax - t; if (rd < 0 && r + rd * h < end) h = (end - r) / rd;
      const k0 = carry(s, a), k1 = carry(mix(s, k0, h / 2), a), k2 = carry(mix(s, k1, h / 2), a), k3 = carry(mix(s, k2, h), a);
      s = tidy(s.map((v, i) => v.map((x, j) => x + h / 6 * (k0[i]![j]! + 2 * k1[i]![j]! + 2 * k2[i]![j]! + k3[i]![j]!)) as V4), a); t += h; this.t.push(t); this.s.push(s);
    }
    this.r = this.s.map(q => ksAt(q, a).r);
  }
  /** At this proper time: a cubic through the carried slopes, then set square. */
  at(t: number): Carried {
    let i = this.t.findIndex(x => x >= t) - 1; if (i === -2) i = this.t.length - 2; i = Math.min(Math.max(i, 0), this.t.length - 2);
    const h = this.t[i + 1]! - this.t[i]!, x = Math.min(Math.max((t - this.t[i]!) / h, 0), 1), p = this.s[i]!, q = this.s[i + 1]!, d0 = carry(p, this.a), d1 = carry(q, this.a);
    return tidy(p.map((v, k) => v.map((a, m) => { const b = q[k]![m]!, c = d0[k]![m]!, d = d1[k]![m]!; return a + x * (h * c + x * (3 * (b - a) - h * (2 * c + d) + x * (2 * (a - b) + h * (c + d)))); }) as V4), this.a);
  }
  /** The first time at which it is as deep as r. */
  timeOf(r: number): number {
    const k = this.r.indexOf(Math.max(...this.r)); if (r >= this.r[k]!) return this.t[k]!;
    for (let i = k + 1; i < this.r.length; i++) if (this.r[i]! <= r) { const a = this.r[i - 1]!, b = this.r[i]!; return this.t[i - 1]! + (a - r) / (a - b) * (this.t[i]! - this.t[i - 1]!); }
    return this.t[this.t.length - 1]!;
  }
  state(r: number): Carried { return this.at(this.timeOf(r)); }
}
/** Without what the eye's own motion does: the axes of one who hovers. Inside there is no such one, so its share goes smoothly to nothing on the way to the horizon. `keep` 1: s itself. */
export function hovering(s: Carried, a: number, keep = 0): Carried {
  const { r, f, l, dr } = ksAt(s, a), x = Math.min(Math.max((r / rPlus(a) - 1.02) / .9, 0), 1), w = x * x * (3 - 2 * x) * (1 - keep);
  if (w <= 0) return s;
  const lower = (v: V4): V4 => { const q = f * sum4(l, v); return [-v[0] + q * l[0], v[1] + q * l[1], v[2] + q * l[2], v[3] + q * l[3]]; }, D = r * r - 2 * r + a * a, cov: V4 = [-1, 2 * r / D * dr[0], 2 * r / D * dr[1], 2 * r / D * dr[2]], L: V4 = [-l[0], l[1], l[2], l[3]], q = f * sum4(L, cov);
  let n: V4 = [-cov[0] - q * L[0], cov[1] - q * L[1], cov[2] - q * L[2], cov[3] - q * L[3]]; const m = Math.sqrt(-sum4(n, lower(n))); n = n.map(v => v / m) as V4; const ln = lower(n);
  const b = [0, 1, 2].map(i => sum4(s[2 + i]!, ln)), g = -sum4(s[1]!, ln), v = b.map(q => q / g), sp = Math.hypot(...v); if (sp < 1e-14) return s;
  const z = Math.atanh(Math.min(sp, 1 - 1e-15)) * w, ax = v.map(q => q / sp), e = [0, 1, 2, 3].map(j => ax[0]! * s[2]![j]! + ax[1]! * s[3]![j]! + ax[2]! * s[4]![j]!) as V4, C = Math.cosh(z), S = Math.sinh(z);
  return [s[0]!, s[1]!.map((q, j) => C * q + S * e[j]!) as V4, ...[0, 1, 2].map(i => s[2 + i]!.map((q, j) => q + ax[i]! * ((C - 1) * e[j]! + S * s[1]![j]!)) as V4)];
}
/** Of the light seen along d (the eye's axes): energy at infinity where the eye measures 1, turning, S theta', S r'; then cosine and sine of theta, cosine and sine of the azimuth. */
function begin(s: Carried, d: readonly number[], a: number, k: Ks): number[] {
  const p = [0, 1, 2, 3].map(j => s[1]![j]! - d[0]! * s[2]![j]! - d[1]! * s[3]![j]! - d[2]! * s[4]![j]!) as V4, { r, f, l, dr } = k, lp = f * sum4(l, p), [, x, y, z] = s[0]!;
  const L = x * (p[2] + lp * l[2]) - y * (p[1] + lp * l[1]), c = z / r, sn = Math.sqrt(Math.max(1 - c * c, 1e-18)), Sg = r * r + a * a * c * c, rr = Sg * (dr[0] * p[1] + dr[1] * p[2] + dr[2] * p[3]), td = -(Sg * p[3] / r - c * rr / r) / sn, w = Math.sqrt(x * x + y * y) * Math.sqrt(r * r + a * a) + 1e-300;
  return [p[0] - lp, L, td, rr, c, sn, (x * r + y * a) / w, (y * r - x * a) / w];
}
/** Struct Hole of observer.wgsl, N steps a radian or so: the four things are straight in d, so a row each says them for every d. */
export function fallRows(s: Carried, a: number, N = 40): number[] {
  const k = ksAt(s, a), g = (d: V3) => begin(s, d, a, k), b = g([0, 0, 0]), e = [g([1, 0, 0]), g([0, 1, 0]), g([0, 0, 1])];
  return [...[0, 1, 2, 3].flatMap(q => [e[0]![q]! - b[q]!, e[1]![q]! - b[q]!, e[2]![q]! - b[q]!, b[q]!]), 1 / k.r, b[5]!, b[4]!, a, b[6]!, b[7]!, 1 / rPlus(a), N];
}
const drift = (u: number, v: number, al: number, K: number, A2: number) => { const p = 1 + al * u * u; return v > 0 ? K * u * u / (p + v) - 1 : (p - v) / (1 - 2 * u + A2 * u * u) - 1; };
const her = (y0: number, d0: number, y1: number, d1: number, h: number, t: number) => y0 + t * (h * d0 + t * (3 * (y1 - y0) - h * (2 * d0 + d1) + t * (2 * (y0 - y1) + h * (d0 + d1))));
/** Where the light seen along d comes from and its frequency seen over sent, for light from rest far away. Null: no star can have sent it. */
export function lookFall(s: Carried, d: readonly number[], a: number, N = 40): { dir: V3; g: number } | null {
  const k = ksAt(s, a), { r } = k, uh = 1 / rPlus(a), b = begin(s, d, a, k), E = b[0]!, [, , , , c, sn, cp, sp] = b as [number, number, number, number, number, number, number, number]; if (E <= 0) return null;
  const L = b[1]! / E, td = b[2]! / E, rr = b[3]! / E, K = td * td + (a * sn - L / sn) ** 2, q = K + 2 * a * L - a * a, al = a * a - a * L, eta = K - (L - a) ** 2, A2 = a * a, c1 = A2 - q; if (r < 1 / uh && 1 + al * uh * uh <= 0) return null;
  let u = 1 / r, v = rr / (r * r), x = sn * cp, y = sn * sp, z = c, ph = 0; const f1 = L / sn; let mx = -(td * c * cp - f1 * sp), my = -(td * c * sp + f1 * cp), mz = td * sn; const F = (u: number) => u * (c1 + 3 * K * u - 2 * A2 * eta * u * u);
  for (let n = 0; n < 4000; n++) {
    const h = 2 / N / Math.sqrt(1 / (1 + u * u) + q / 4 + 4.5 * K * u), h8 = h * h / 8, h2 = h * h / 2, a1 = F(u); let w = q + 2 * A2 * z * z; const bx = -w * x, by = -w * y, bz = -w * z + A2 * z;
    const ua = u + h / 2 * v + h8 * a1, xa = x + h / 2 * mx + h8 * bx, ya = y + h / 2 * my + h8 * by, za = z + h / 2 * mz + h8 * bz, a2 = F(ua); w = q + 2 * A2 * za * za; const cx = -w * xa, cy = -w * ya, cz = -w * za + A2 * za;
    const ub = u + h * v + h2 * a2, xb = x + h * mx + h2 * cx, yb = y + h * my + h2 * cy, zb = z + h * mz + h2 * cz, a3 = F(ub); w = q + 2 * A2 * zb * zb; const ex = -w * xb, ey = -w * yb, ez = -w * zb + A2 * zb, h6 = h * h / 6;
    let u1 = u + h * v + h6 * (a1 + 2 * a2), v1 = v + h / 6 * (a1 + 4 * a2 + a3), g = h; const end = u1 <= 0;
    if (end) { let t = u / (u - u1); for (let i = 0; i < 5; i++) { const A = h * v, B = 3 * (u1 - u) - h * (2 * v + v1), C = 2 * (u - u1) + h * (v + v1); t -= (u + t * (A + t * (B + t * C))) / (A + t * (2 * B + 3 * t * C)); } g = h * t; u1 = 0; v1 = -1; }
    const nx = x + h * mx + h6 * (bx + 2 * cx), ny = y + h * my + h6 * (by + 2 * cy), nz = z + h * mz + h6 * (bz + 2 * cz), px = mx + h / 6 * (bx + 4 * cx + ex), py = my + h / 6 * (by + 4 * cy + ey), pz = mz + h / 6 * (bz + 4 * cz + ez);
    if (a) { const um = .5 * (u + u1) + g / 8 * (v - v1), vm = 1.5 * (u1 - u) / g - .25 * (v + v1); ph -= g / 6 * a * (drift(u, -v, al, K, A2) + 4 * drift(um, -vm, al, K, A2) + drift(u1, -v1, al, K, A2)); }
    if (end) { const t = g / h, X = her(x, mx, nx, px, h, t), Y = her(y, my, ny, py, h, t), Z = her(z, mz, nz, pz, h, t), o = 1 / Math.sqrt(X * X + Y * Y + Z * Z), C = Math.cos(ph), S = Math.sin(ph); return { dir: [(C * X - S * Y) * o, (S * X + C * Y) * o, Z * o], g: 1 / E }; }
    u = u1; v = v1; x = nx; y = ny; z = nz; mx = px; my = py; mz = pz; if (v > 0 && u >= uh) return null;
  }
  return null;
}

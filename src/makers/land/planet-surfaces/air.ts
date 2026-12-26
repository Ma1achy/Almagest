// A plain spherical atmosphere: single scattering marched, higher orders by the isotropic closed sum (method: Hillaire 2020, PRIOR).
// Stand-in for the atmosphere job. What the surface needs from that job is this file's interface:
// sunlight reaching a point, sky irradiance, sky radiance by direction, and haze and transmittance along a segment.
import { type V3, clamp, dot, len, mad, sat, smooth } from './core.ts';

export interface AirKind { top: number; ray: number; hr: number; mie: number; hm: number; mieSlope: number; ssa: (um: number) => number; g: number; ozone: number; ground: number; refr?: number }
const CHAPPUIS: [number, number][] = [[0.4, 0], [0.43, 0.02], [0.46, 0.08], [0.49, 0.25], [0.52, 0.42], [0.55, 0.72], [0.58, 1.0], [0.61, 0.98], [0.645, 0.58], [0.69, 0.27], [0.75, 0.08], [0.85, 0]];
const pick = (t: [number, number][], x: number) => { if (x <= t[0]![0]) return t[0]![1]; for (let i = 1; i < t.length; i++) if (x < t[i]![0]) return t[i - 1]![1] + (t[i]![1] - t[i - 1]![1]) * (x - t[i - 1]![0]) / (t[i]![0] - t[i - 1]![0]); return t[t.length - 1]![1]; };
/** Per metre at the ground, 0.55 micron. PRIOR values. */
export const AIR: Record<string, AirKind> = {
  earth: { top: 80e3, ray: 1.16e-5, hr: 8000, mie: 6e-6, hm: 1300, mieSlope: 1.0, ssa: () => 0.94, g: 0.78, ozone: 1.9e-6, ground: 0.12 },
  ocean: { top: 70e3, ray: 1.7e-5, hr: 6300, mie: 7e-6, hm: 1200, mieSlope: 0.6, ssa: () => 0.985, g: 0.78, ozone: 1.7e-6, ground: 0.07 },
  mars: { top: 75e3, ray: 1.8e-7, hr: 11000, mie: 1.1e-5, hm: 10500, mieSlope: 0, ssa: um => pick([[0.4, 0.58], [0.48, 0.70], [0.55, 0.82], [0.6, 0.91], [0.7, 0.965], [1, 0.97]], um), g: 0.7, ozone: 0, ground: 0.2 },
};
const NR = 28, NM = 96, MR = 12, MM = 32, DS = 26, DE = 26, DA = 13;

export class Air {
  k: AirKind; R: number; n: number; um: number[]; br: Float64Array; bm: Float64Array; am: Float64Array; bo: Float64Array;
  T: Float64Array; M: Float64Array; dome: Float64Array; E: Float64Array;
  constructor(k: AirKind, R: number, um: number[]) {
    this.k = k; this.R = R; this.um = um; const n = this.n = um.length;
    this.br = Float64Array.from(um, x => k.ray * (0.55 / x) ** 4.09); this.bm = Float64Array.from(um, x => k.mie * (0.55 / x) ** k.mieSlope);
    this.am = Float64Array.from(um, x => k.ssa(x)); this.bo = Float64Array.from(um, x => k.ozone * pick(CHAPPUIS, x));
    this.T = new Float64Array(NR * NM * n); this.M = new Float64Array(MR * MM * n); this.dome = new Float64Array(DS * DE * DA * n); this.E = new Float64Array(DS * n);
    this.tables();
  }
  dens(h: number): [number, number, number] { return [Math.exp(-h / this.k.hr), Math.exp(-h / this.k.hm), Math.max(0, 1 - Math.abs(h - 25e3) / 15e3)]; }
  private horizon(r: number) { const q = this.R / r; return -Math.sqrt(Math.max(0, 1 - q * q)); }
  /** Transmittance to space from radius r toward cosine mu; 0 under the horizon, softened over `soft` rad of sun. */
  sun(r: number, mu: number, out: Float64Array, soft = 0.0047): void {
    const n = this.n, h = clamp(r - this.R, 0, this.k.top), mh = this.horizon(Math.max(r, this.R)), vis = smooth(-soft, soft, mu - mh);
    if (vis <= 0) { out.fill(0); return; }
    const y = Math.sqrt(h / this.k.top) * (NR - 1), x = Math.sqrt(sat((mu - mh) / (1 - mh))) * (NM - 1), i = Math.min(y | 0, NR - 2), j = Math.min(x | 0, NM - 2), a = y - i, b = x - j, T = this.T;
    for (let l = 0; l < n; l++) { const o = (i * NM + j) * n + l, p = o + NM * n; out[l] = vis * Math.exp(-((T[o]! * (1 - b) + T[o + n]! * b) * (1 - a) + (T[p]! * (1 - b) + T[p + n]! * b) * a)); }
  }
  private multi(r: number, mu: number, out: Float64Array) {
    const n = this.n, y = Math.sqrt(clamp((r - this.R) / this.k.top, 0, 1)) * (MR - 1), x = clamp((mu + 0.4) / 1.4, 0, 1) * (MM - 1), i = Math.min(y | 0, MR - 2), j = Math.min(x | 0, MM - 2), a = y - i, b = x - j;
    for (let l = 0; l < n; l++) { const o = (i * MM + j) * n + l, p = o + MM * n; out[l] = (this.M[o]! * (1 - b) + this.M[o + n]! * b) * (1 - a) + (this.M[p]! * (1 - b) + this.M[p + n]! * b) * a; }
  }
  /** Haze (per unit starlight) and transmittance from t0 to t1 along a ray. sunDir unit. `shade` 0..1 dims single scattering. */
  segment(o: V3, d: V3, t0: number, t1: number, sunDir: V3, L: Float64Array, Tr: Float64Array, steps = 24, useMulti = true): void {
    const n = this.n, k = this.k; L.fill(0); Tr.fill(1);
    const rt = this.R + k.top, b = dot(o, d), c = dot(o, o) - rt * rt, q = b * b - c; if (q <= 0) return;
    const s = Math.sqrt(q); t0 = Math.max(t0, -b - s); t1 = Math.min(t1, -b + s); if (t1 <= t0) return;
    const mu = dot(d, sunDir), pr = 3 / (16 * Math.PI) * (1 + mu * mu), g = k.g, pm = 3 / (8 * Math.PI) * (1 - g * g) * (1 + mu * mu) / ((2 + g * g) * (1 + g * g - 2 * g * mu) ** 1.5);
    let prev = t0; const near = len(o) < this.R + 30e3;
    for (let i = 0; i < steps; i++) {
      const x = (i + 1) / steps, t = near ? t0 + (t1 - t0) * x * x : t0 + (t1 - t0) * x, dt = t - prev, tm = prev + dt * 0.5; prev = t;
      const p = mad(o, d, tm), r = len(p), h = Math.max(0, r - this.R), [dr, dm, dz] = this.dens(h), ms = dot(p, sunDir) / r;
      this.sun(r, ms, A); if (useMulti) this.multi(r, ms, B);
      for (let l = 0; l < n; l++) {
        const sr = this.br[l]! * dr, em = this.bm[l]! * dm, sm = em * this.am[l]!, e = sr + em + this.bo[l]! * dz, a = Math.exp(-e * dt), S = (sr * pr + sm * pm) * A[l]! + (useMulti ? (sr + sm) * B[l]! : 0);
        L[l]! += Tr[l]! * S * (e > 1e-14 ? (1 - a) / e : dt); Tr[l]! *= a;
      }
    }
  }
  private tables() {
    const n = this.n, R = this.R, k = this.k;
    for (let i = 0; i < NR; i++) for (let j = 0; j < NM; j++) {
      const r = R + k.top * (i / (NR - 1)) ** 2, mh = this.horizon(r), m = mh + (1 - mh) * (j / (NM - 1)) ** 2 + (j ? 0 : 1e-6), b = r * m, e = -b + Math.sqrt(Math.max(0, b * b - r * r + (R + k.top) ** 2)), N = 160, s: V3 = [0, 0, 0];
      for (let q = 0; q < N; q++) { const t = e * ((q + 0.5) / N) ** 1.5, dt = e * (((q + 1) / N) ** 1.5 - (q / N) ** 1.5), D = this.dens(Math.max(0, Math.sqrt(r * r + t * t + 2 * r * m * t) - R)); s[0] += D[0] * dt; s[1] += D[1] * dt; s[2] += D[2] * dt; }
      for (let l = 0; l < n; l++) this.T[(i * NM + j) * n + l] = this.br[l]! * s[0] + this.bm[l]! * s[1] + this.bo[l]! * s[2];
    }
    const L = new Float64Array(n), Tr = new Float64Array(n), s2 = new Float64Array(n), f = new Float64Array(n), G = new Float64Array(n);
    for (let i = 0; i < MR; i++) for (let j = 0; j < MM; j++) {
      const r = R + 5 + (k.top - 10) * (i / (MR - 1)) ** 2, ms = -0.4 + 1.4 * j / (MM - 1), sun: V3 = [Math.sqrt(Math.max(0, 1 - ms * ms)), 0, ms], o: V3 = [0, 0, r]; s2.fill(0); f.fill(0);
      const ND = 48;
      for (let q = 0; q < ND; q++) {
        const z = 1 - (2 * q + 1) / ND, a = q * 2.399963, w = Math.sqrt(1 - z * z), d: V3 = [w * Math.cos(a), w * Math.sin(a), z], b = r * z, c = r * r - R * R, D = b * b - c, hit = z < 0 && D > 0 ? -b - Math.sqrt(D) : 1e9;
        // light scattered once toward here with an even phase, and the share an even glow would return
        const top = -b + Math.sqrt(b * b - r * r + (R + k.top) ** 2), e = Math.min(hit, top), N = 14; Tr.fill(1); let p0 = 0;
        for (let u = 0; u < N; u++) {
          const t = e * ((u + 1) / N) ** 1.5, dt = t - p0, tm = p0 + dt / 2; p0 = t; const p = mad(o, d, tm), rr = len(p), [dr, dm, dz] = this.dens(Math.max(0, rr - R)); this.sun(rr, dot(p, sun) / rr, A);
          for (let l = 0; l < n; l++) { const sc = this.br[l]! * dr + this.bm[l]! * dm * this.am[l]!, ex = this.br[l]! * dr + this.bm[l]! * dm + this.bo[l]! * dz, a1 = Math.exp(-ex * dt), g1 = ex > 1e-14 ? (1 - a1) / ex : dt; s2[l]! += Tr[l]! * sc * A[l]! / (4 * Math.PI) * g1 / ND; f[l]! += Tr[l]! * sc * g1 / ND; Tr[l]! *= a1; }
        }
        if (hit < 1e8) { const p = mad(o, d, hit), m0 = dot(p, sun) / R; if (m0 > 0) { this.sun(R, m0, G); for (let l = 0; l < n; l++) s2[l]! += Tr[l]! * G[l]! * m0 * k.ground / Math.PI / ND; } }
      }
      for (let l = 0; l < n; l++) this.M[(i * MM + j) * n + l] = s2[l]! / (1 - f[l]!);
    }
    for (let i = 0; i < DS; i++) {
      const ms = this.dsMu(i), sun: V3 = [Math.sqrt(1 - ms * ms), 0, ms], o: V3 = [0, 0, R + 2];
      for (let e = 0; e < DE; e++) for (let a = 0; a < DA; a++) {
        const z = (e / (DE - 1)) ** 2, w = Math.sqrt(1 - z * z), az = Math.PI * (a / (DA - 1)) ** 1.5; this.segment(o, [w * Math.cos(az), w * Math.sin(az), Math.max(z, 0.002)], 0, 1e9, sun, L, Tr, 26); this.dome.set(L, ((i * DE + e) * DA + a) * n);
      }
      for (let e = 0; e < 24; e++) for (let a = 0; a < 24; a++) { const z = Math.sqrt((e + 0.5) / 24); this.sky(ms, z, Math.cos(Math.PI * (a + 0.5) / 24), L); for (let l = 0; l < n; l++) this.E[i * n + l]! += L[l]! * Math.PI / 576; }
    }
  }
  private dsMu(i: number) { const x = i / (DS - 1) * 2 - 0.55; return clamp(Math.sign(x) * Math.abs(x) ** 1.6 * 0.483, -0.35, 1); }
  private dsX(mu: number) { return clamp((Math.sign(mu) * (Math.abs(mu) / 0.483) ** (1 / 1.6) + 0.55) / 2 * (DS - 1), 0, DS - 1.001); }
  /** Sky radiance seen from the ground, per unit starlight: sun cosine, view cosine, cosine of azimuth from the sun. */
  sky(ms: number, mv: number, ca: number, out: Float64Array): void {
    const n = this.n, x = this.dsX(ms), y = Math.sqrt(sat(mv)) * (DE - 1), z = (Math.acos(clamp(ca, -1, 1)) / Math.PI) ** (1 / 1.5) * (DA - 1), i = x | 0, j = Math.min(y | 0, DE - 2), k = Math.min(z | 0, DA - 2), a = x - i, b = y - j, c = z - k, D = this.dome;
    for (let l = 0; l < n; l++) { let s = 0; for (let q = 0; q < 8; q++) s += (q & 1 ? a : 1 - a) * (q & 2 ? b : 1 - b) * (q & 4 ? c : 1 - c) * D[(((i + (q & 1)) * DE + j + ((q >> 1) & 1)) * DA + k + (q >> 2)) * n + l]!; out[l] = s; }
  }
  /** Sky irradiance on level ground per unit starlight. */
  skyE(ms: number, out: Float64Array): void { const n = this.n, x = this.dsX(ms), i = x | 0, a = x - i; for (let l = 0; l < n; l++) out[l] = this.E[i * n + l]! * (1 - a) + this.E[i * n + n + l]! * a; }
}
const A = new Float64Array(32), B = new Float64Array(32);

// @ts-nocheck
// The old makers' own text (cloud/buildings 18d744f11, photoreal/tools/objects/planet-wind/terrain.ts): only where it imports from is changed, and what it asked of files. Do not edit; ask it from outside.
// Wind near land, as a stored page around a place: air squeezed through gaps and led round hills (a mass-keeping solve),
// slowed and stirred behind them (a wake carried downwind), faster on crests, and the daily breeze between sea and land.
// Approximate: one layer. Made on the CPU with fixed step counts, so every machine gets the same page.
import { type V3, basis, clamp, cross, dot, mix, sat, smooth, unit } from '../planet-surfaces/core.ts';
import type { Ground, WindBody } from './wind.ts';
import { type Weather, weatherState } from './weather.ts';

export interface PageAt { x: number; y: number; /** 1 inside, falling to 0 at the rim. */ w: number; /** Extra stirring behind hills, share of the free wind. */ stir: number }
export class Page {
  c: V3; ax: V3; ay: V3; R: number; half: number; n: number; u: Float32Array; v: Float32Array; stir: Float32Array; h: Float32Array; coast: Float32Array;
  constructor(b: WindBody, weather: Weather, ground: Ground, c: V3, half: number, n: number, t: number) {
    this.c = unit(c); [this.ax, this.ay] = basis(this.c); this.R = b.R; this.half = half; this.n = n; const N = n * n, dx = 2 * half / n, u = this.u = new Float32Array(N), v = this.v = new Float32Array(N), h = this.h = new Float32Array(N), D = new Float32Array(N), s = weatherState(); this.stir = new Float32Array(N); this.coast = new Float32Array(N);
    const depth = weather.at(this.c, t, s).depth;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = j * n + i, d = this.dir((i + 0.5) * dx - half, (j + 0.5) * dx - half); weather.at(d, t, s); u[o] = dot(s.v, this.ax); v[o] = dot(s.v, this.ay); h[o] = Math.max(0, ground.height(d, dx)); this.coast[o] = ground.height(d, dx) > 0 ? 1 : 0; D[o] = Math.max(depth - h[o]!, 0.12 * depth) / depth; }
    // mass keeping: find L with div(D grad L) = div(D u); then u -= grad L. Red-black relaxation with fixed sweeps on a ladder of grids.
    const solve = (rhs: Float32Array, DD: Float32Array, m: number, q: number, L: Float32Array): void => {
      if (m >= 32) { const k = m >> 1, r2 = new Float32Array(k * k), D2 = new Float32Array(k * k), L2 = new Float32Array(k * k); for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const a = 2 * j * m + 2 * i; r2[j * k + i] = (rhs[a]! + rhs[a + 1]! + rhs[a + m]! + rhs[a + m + 1]!) / 4; D2[j * k + i] = (DD[a]! + DD[a + 1]! + DD[a + m]! + DD[a + m + 1]!) / 4; } solve(r2, D2, k, q * 2, L2); for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) L[j * m + i] = L2[(j >> 1) * k + (i >> 1)]!; }
      const w = 1.7; for (let it = 0; it < 90; it++) for (let c2 = 0; c2 < 2; c2++) for (let j = 0; j < m; j++) for (let i = (j + c2) & 1; i < m; i += 2) { const o = j * m + i, d0 = DD[o]!, e = i < m - 1 ? (d0 + DD[o + 1]!) / 2 : d0, f = i ? (d0 + DD[o - 1]!) / 2 : d0, g = j < m - 1 ? (d0 + DD[o + m]!) / 2 : d0, k = j ? (d0 + DD[o - m]!) / 2 : d0, S = e * (i < m - 1 ? L[o + 1]! : 0) + f * (i ? L[o - 1]! : 0) + g * (j < m - 1 ? L[o + m]! : 0) + k * (j ? L[o - m]! : 0); L[o] = L[o]! + w * ((S - rhs[o]! * q * q) / (e + f + g + k) - L[o]!); }
    };
    // faces between cells: fluxes D u; keep them and return to centres at the end
    const fu = new Float32Array(N), fv = new Float32Array(N), rhs = new Float32Array(N), L = new Float32Array(N), at = (A: Float32Array, i: number, j: number) => A[clamp(j, 0, n - 1) * n + clamp(i, 0, n - 1)]!;
    // the weather's own spreading or gathering is kept: only the part the ground causes is removed
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = j * n + i, d0 = D[o]!; fu[o] = (d0 + at(D, i + 1, j)) / 2 * (u[o]! + at(u, i + 1, j)) / 2; fv[o] = (d0 + at(D, i, j + 1)) / 2 * (v[o]! + at(v, i, j + 1)) / 2; }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = j * n + i, div0 = (at(u, i + 1, j) - at(u, i - 1, j) + at(v, i, j + 1) - at(v, i, j - 1)) / (2 * dx); rhs[o] = (fu[o]! - (i ? fu[o - 1]! : fu[o]!) + fv[o]! - (j ? fv[o - n]! : fv[o]!)) / dx - D[o]! * div0; }
    solve(rhs, D, n, dx, L);
    const uu = new Float32Array(N), vv = new Float32Array(N); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = j * n + i; uu[o] = u[o]! - (at(L, i + 1, j) - at(L, i - 1, j)) / (2 * dx); vv[o] = v[o]! - (at(L, i, j + 1) - at(L, i, j - 1)) / (2 * dx); }
    // shelter: walk upwind; ground standing above here casts a wake about ten heights long, and many times that when it stands through the whole mixed layer (trade-wind islands); crests above their surroundings run faster
    const hb = dx > 150 ? blur(blur(h, n, Math.max(1, Math.round(2500 / dx))), n, Math.max(1, Math.round(2500 / dx))).map((x, i) => Math.max(1.5 * x, h[i]!)) : h, steps = 72; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const o = j * n + i; let x = i, y = j, sh = 0, dist = 0; const h0 = h[o]!; let up = 0, cnt = 0;
      for (let q = 0; q < steps; q++) { const a = clamp(Math.round(y), 0, n - 1) * n + clamp(Math.round(x), 0, n - 1), U = Math.hypot(uu[a]!, vv[a]!) + 1e-6, st = 1 + q * 0.06; x -= uu[a]! / U * st; y -= vv[a]! / U * st; dist += st * dx; if (x < 0 || y < 0 || x > n - 1 || y > n - 1) break; const H = hb[Math.round(y) * n + Math.round(x)]! - h0; if (H > 0) sh = Math.max(sh, 1 / (1 + (dist / ((7 + 45 * smooth(0.3, 1.3, H / depth)) * H)) ** 2) * (dx > 150 ? smooth(80, 300, H) : smooth(0, 0.08, H / dist))); if (q < 12) { up += h[Math.round(y) * n + Math.round(x)]!; cnt++; } }
      const crest = cnt ? clamp((h0 - up / cnt) / (dx * cnt) * 1.6, -0.3, 0.6) : 0, k = (1 - 0.72 * sh) * (1 + crest) * mix(1, 0.62, this.coast[o]!); u[o] = uu[o]! * k; v[o] = vv[o]! * k; this.stir[o] = 0.35 * sh;
    }
    // sea breeze: air moves from the cool to the warm side, most in the afternoon, within some 30 km; weaker against strong wind
    const lon = Math.atan2(this.c[1], this.c[0]), hour = b.locked ? 0 : 2 * Math.PI * t / b.day - lon, sun = Math.max(Math.hypot(this.c[0], this.c[1]), 0), swing = b.locked ? 0 : Math.sin(hour + Math.PI / 2 - 0.9) * sun, mean = Math.hypot(at(uu, n >> 1, n >> 1), at(vv, n >> 1, n >> 1)), amp = 4.5 * (b.mean ?? 6) / 6.6 * (swing > 0 ? swing : 0.4 * swing) / (1 + (mean / 9) ** 2);
    if (Math.abs(amp) > 0.05) { let B = Float32Array.from(this.coast); const rad = Math.max(1, Math.round(Math.min(18e3, half / 3) / dx)); for (let p = 0; p < 3; p++) B = blur(B, n, rad); const top = 0.5 / (rad * 1.7 * dx); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = j * n + i; u[o] = u[o]! + amp * clamp((at(B, i + 1, j) - at(B, i - 1, j)) / (2 * dx) / top, -1, 1); v[o] = v[o]! + amp * clamp((at(B, i, j + 1) - at(B, i, j - 1)) / (2 * dx) / top, -1, 1); } }
  }
  dir(x: number, y: number): V3 { const a = x / this.R, b = y / this.R, w = Math.sqrt(Math.max(0, 1 - a * a - b * b)); return [this.ax[0] * a + this.ay[0] * b + this.c[0] * w, this.ax[1] * a + this.ay[1] * b + this.c[1] * w, this.ax[2] * a + this.ay[2] * b + this.c[2] * w]; }
  private r: PageAt = { x: 0, y: 0, w: 0, stir: 0 };
  /** Wind on the page at a direction; null outside. x, y along the page's axes. */
  read(d: V3): PageAt | null {
    if (dot(d, this.c) < 0) return null; const n = this.n, k = n / (2 * this.half), x = (dot(d, this.ax) * this.R + this.half) * k - 0.5, y = (dot(d, this.ay) * this.R + this.half) * k - 0.5; if (x < 0 || y < 0 || x > n - 1.001 || y > n - 1.001) return null;
    const i = x | 0, j = y | 0, p = x - i, q = y - j, o = j * n + i, f = (A: Float32Array) => (A[o]! * (1 - p) + A[o + 1]! * p) * (1 - q) + (A[o + n]! * (1 - p) + A[o + n + 1]! * p) * q, e = Math.max(Math.abs(x / n - 0.5), Math.abs(y / n - 0.5));
    this.r.x = f(this.u); this.r.y = f(this.v); this.r.stir = f(this.stir); this.r.w = sat(smooth(0.5, 0.36, e)); return this.r;
  }
  vec(x: number, y: number): V3 { return [this.ax[0] * x + this.ay[0] * y, this.ax[1] * x + this.ay[1] * y, this.ax[2] * x + this.ay[2] * y]; }
}
function blur(a: Float32Array, n: number, r: number): Float32Array<ArrayBuffer> { const b = new Float32Array(n * n), c = new Float32Array(n * n), w = 2 * r + 1; for (let j = 0; j < n; j++) { let s = 0; for (let i = -r; i <= r; i++) s += a[j * n + clamp(i, 0, n - 1)]!; for (let i = 0; i < n; i++) { b[j * n + i] = s / w; s += a[j * n + Math.min(i + r + 1, n - 1)]! - a[j * n + Math.max(i - r, 0)]!; } } for (let i = 0; i < n; i++) { let s = 0; for (let j = -r; j <= r; j++) s += b[clamp(j, 0, n - 1) * n + i]!; for (let j = 0; j < n; j++) { c[j * n + i] = s / w; s += b[Math.min(j + r + 1, n - 1) * n + i]! - b[Math.max(j - r, 0) * n + i]!; } } return c; }
void cross;

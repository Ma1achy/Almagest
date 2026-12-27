// Layered country cut by streams and worn back from them. Two steps: a stream net and the time a retreating scarp takes to
// reach every point; then one profile through the region's rock column, cliffs in hard beds and slopes in soft ones.
// The same map read at a later age turns canyons into mesas, mesas into buttes, buttes into a plain with a few towers.
import { cell, cells, noise, sat, shown, smooth } from '../../planet-surfaces/core.ts';
import { type Bed, column } from '../../relief/beds.ts';
import { DUSTY, type Dress, type Ground, type Look, mottle } from '../scene.ts';
import { flat } from '../../terrain/noise.ts';
import { type Rock, faceMost, faceOut } from '../../terrain/face.ts';
import { floorAt, top as open } from '../../terrain/floor.ts';
import { keep } from '../store.ts';
import { Tile } from '../tile.ts';

/** Smallest-first queue of cells by value. */
class Heap { v: Float32Array; k: Int32Array; n = 0; constructor(c: number) { this.v = new Float32Array(c); this.k = new Int32Array(c); }
  push(v: number, k: number) { let i = this.n++; while (i) { const p = (i - 1) >> 1; if (this.v[p]! <= v) break; this.v[i] = this.v[p]!; this.k[i] = this.k[p]!; i = p; } this.v[i] = v; this.k[i] = k; }
  pop(): number { const r = this.k[0]!, v = this.v[--this.n]!, k = this.k[this.n]!; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= this.n) break; if (c + 1 < this.n && this.v[c + 1]! < this.v[c]!) c++; if (this.v[c]! >= v) break; this.v[i] = this.v[c]!; this.k[i] = this.k[c]!; i = c; } this.v[i] = v; this.k[i] = k; return r; } }
/** Noise that repeats over n cells: blended from wrapped copies. */
const loop = (x: number, y: number, n: number, l: number, s: number) => { const f = (a: number, b: number) => noise(a / l, b / l, 0.5, s), u = x / n, v = y / n; const p = smooth(0, 1, u), q = smooth(0, 1, v); return ((f(x, y) * (1 - p) + f(x - n, y) * p) * (1 - q) + (f(x, y - n) * (1 - p) + f(x - n, y - n) * p) * q) / Math.sqrt((1 - 2 * p * (1 - p)) * (1 - 2 * q * (1 - q))); };
/** Metres a scarp has to retreat from the streams to reach each cell. Streams come from water routed over a rough tilted plain. */
export function reach(n: number, dx: number, seed: number, area: number): Float32Array {
  const m = n - 1, N = n * n, z = new Float32Array(N), fill = new Float32Array(N).fill(1e9), to = new Int32Array(N).fill(-1), order = new Int32Array(N), L = n * dx, near = [1, 0, -1, 0, 0, 1, 0, -1, 1, 1, 1, -1, -1, 1, -1, -1]; let c = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let h = 0, l = n / 3, a = 1; for (let o = 0; o < 6; o++, l /= 2, a *= 0.62) h += a * loop(x, y, n, l, seed + o); z[y * n + x] = h; }
  const H = new Heap(N * 2); let low = 0; for (let i = 0; i < N; i++) if (z[i]! < z[low]!) low = i; fill[low] = z[low]!; H.push(fill[low]!, low);
  while (H.n) { const i = H.pop(); if (order[c - 1] === i && c) continue; order[c++] = i; const x = i & m, y = (i / n) | 0; for (let k = 0; k < 8; k++) { const j = ((y + near[2 * k + 1]!) & m) * n + ((x + near[2 * k]!) & m); if (fill[j]! < 1e8) continue; fill[j] = Math.max(z[j]!, fill[i]! + 1e-5); to[j] = i; H.push(fill[j]!, j); } }
  const A = new Float32Array(N).fill(dx * dx); for (let q = c - 1; q > 0; q--) { const i = order[q]!; if (to[i]! >= 0) A[to[i]!]! += A[i]!; }
  // a front from the streams, faster where the rock is broken; first-order upwind solution of |grad T| = 1 / speed
  const T = new Float32Array(N).fill(1e9), done = new Uint8Array(N), Q = new Heap(N * 5); for (let i = 0; i < N; i++) if (A[i]! > area) { T[i] = -1.1 * dx * 0 - 14 * (A[i]! / 1e6) ** 0.4; Q.push(T[i]!, i); }
  while (Q.n) { const i = Q.pop(); if (done[i]) continue; done[i] = 1; const x = i & m, y = (i / n) | 0; for (let k = 0; k < 4; k++) { const X = (x + near[2 * k]!) & m, Y = (y + near[2 * k + 1]!) & m, j = Y * n + X; if (done[j]) continue; const a = Math.min(T[Y * n + ((X + 1) & m)]!, T[Y * n + ((X - 1) & m)]!), b = Math.min(T[((Y + 1) & m) * n + X]!, T[((Y - 1) & m) * n + X]!), w = dx * Math.exp(-0.45 * loop(X, Y, n, 420 / dx, seed + 50) - 0.3 * loop(X, Y, n, 130 / dx, seed + 51)), t = Math.abs(a - b) >= w ? Math.min(a, b) + w : 0.5 * (a + b + Math.sqrt(2 * w * w - (a - b) ** 2)); if (t < T[j]!) { T[j] = t; Q.push(t, j); } } }
  void L; return T;
}
export interface CliffSpec { seed: number; n?: number; dx?: number; /** m2 of catchment that keeps a stream */ area?: number; /** metres the scarps have gone back */ age: number; /** m of relief to cut */ relief: number; column?: number; plant?: number }
interface Step { z: number; bed: Bed; hard: boolean }
/** Height against retreat distance, on a 1 m table with coarser copies. */
export class Profile {
  lv: Float32Array[]; inv: Float32Array; steps: Step[] = []; width: number; top: number; from: number;
  constructor(seed: number, relief: number) {
    const all = column(seed).beds; let a = 0, best = -1e9;                                     // a window of the column capped by a thick hard bed
    for (let i = 3; i < all.length; i++) { const b = all[i]!; if (b.hard < 0.7 || b.top < relief + 60) continue; let j = i; while (j > 0 && b.top - all[j - 1]!.top + all[j - 1]!.thick < relief) j--; const score = Math.min(b.thick, 90) + (all[i - 1]!.hard < 0.5 ? 40 : 0) + (all[j]!.hard < 0.5 ? 20 : 0); if (score > best) { best = score; a = i; } }
    const cap = all[a]!; this.from = cap.top - relief; const pts: [number, number][] = [[-1e4, 0], [0, 0]]; let D = 0;
    for (const b of all) { if (b.top <= this.from || b.top > cap.top) continue; const lo = Math.max(b.top - b.thick, this.from) - this.from, hi = b.top - this.from, t = hi - lo, hard = b.hard > 0.6; this.steps.push({ z: hi, bed: b, hard }); if (hard) { const parts = Math.max(1, Math.round(t / 45)); for (let p = 0; p < parts; p++) { D += t / parts * 0.09; pts.push([D, lo + t * (p + 1) / parts]); if (p < parts - 1) { D += 3 + 0.04 * t; pts.push([D, lo + t * (p + 1) / parts + 1]); } } D += b === cap ? 0 : 6 + 0.25 * t; pts.push([D, hi + 0.5]); } else { D += 0.45 * t / 0.75; pts.push([D, lo + 0.45 * t]); D += 0.55 * t / 0.62 * 0.8; pts.push([D, hi]); } }
    this.width = D; this.top = relief; const M = 4096, base = new Float32Array(M); let q = 0; for (let i = 0; i < M; i++) { while (q < pts.length - 1 && pts[q + 1]![0] <= i) q++; const p = pts[q]!, r = pts[q + 1]; base[i] = r ? p[1] + (r[1] - p[1]) * (i - p[0]) / (r[0] - p[0]) : relief + Math.min(6, (i - D) * 0.01); }
    this.inv = new Float32Array(Math.ceil(relief) + 2).fill(D); for (let i = M - 1; i >= 0; i--) { const z = Math.floor(base[i]!); for (let k = z; k >= 0 && k < this.inv.length && this.inv[k]! > i; k--) this.inv[k] = i; }
    this.lv = [base]; for (let m = M; m > 8; m >>= 1) { const s = this.lv.at(-1)!, o = new Float32Array(m >> 1); for (let i = 0; i < o.length; i++) o[i] = (s[2 * i]! + s[2 * i + 1]!) / 2; this.lv.push(o); }
  }
  at(d: number, fp: number): number { const l = Math.max(0, Math.min(this.lv.length - 2, Math.log2(Math.max(fp, 1)))), i = l | 0, t = l - i, a = this.one(d, i); return t < 0.02 ? a : a * (1 - t) + t * this.one(d, i + 1); }
  private one(d: number, l: number) { const a = this.lv[l]!, x = Math.max(0, Math.min(a.length - 1.001, d / (1 << l) - (l ? 0.5 : 0))), i = x | 0, f = x - i; return a[i]! * (1 - f) + a[i + 1]! * f; }
  bed(z: number): Step { for (const s of this.steps) if (z <= s.z) return s; return this.steps.at(-1)!; }
}
export class Cliffs implements Ground {
  air = DUSTY; steep = true; dress: Dress; rock: Rock; T: Tile; p: Profile; s: CliffSpec; top: number;
  constructor(s: CliffSpec) { const n = s.n ?? 1024, dx = s.dx ?? 6; this.s = s; this.T = new Tile(keep(`reach-${s.seed}-${n}-${dx}-${s.area ?? 2e5}`, () => reach(n, dx, s.seed, s.area ?? 2e5)), n, dx); this.p = new Profile(s.column ?? s.seed, s.relief); this.top = s.relief + 20; this.rock = { bed: 6.5, joint: 9, massive: 0.35, relief: 0.42, stain: 0.55, strike: 0.6, seed: s.seed };
    const plant = s.plant ?? 0.25; this.dress = { rock: this.rock, z0: 5, floor: { stone: 1.1, cover: 0.34, sharp: 0.7, wash: 46, shrub: 0.55, shrubs: 0.55 * plant, tuft: 0.35 * plant, rough: 0.05, seed: s.seed + 200 }, loose: (_x, _y, st) => smooth(1.05, 0.5, st), tilt: (x, y) => this.tilt(x, y), sand: [['sand', 0.5]], stone: [['redRock', 0.45], ['shale', 0.22]], shrub: 'forest', tuft: 'dryGrass' }; }
  /** Slope at large: apron and soft beds steep, plain and tops flat. */
  tilt(x: number, y: number): number { const d = this.T.at(x, y, 8) - this.s.age; return 0.62 * smooth(-25, 12, d) * smooth(this.p.width + 4, this.p.width - 8, d); }
  /** Retreat distance left at a point: joints break hard rock into blocks, water ribs the soft slopes. */
  d(x: number, y: number, fp: number): number {
    let d = this.T.at(x, y, fp) - this.s.age; if (d < -60) return d; const s = this.s.seed;
    if (d < this.p.width + 60) { for (const [l, a] of [[95, 15], [38, 5]] as const) { const w = shown(l * 0.6, fp); if (w <= 0) continue; const u = 0.82 * x + 0.57 * y, v = -0.57 * x + 0.82 * y; cells(u / l, v / l * 0.8, 0.5, s + l); const in_ = smooth(0, 0.2, cell.edge); d += w * a * (0.35 + 0.65 * sat(0.6 + 0.8 * flat(x / 160, y / 160, s + l + 1))) * (in_ * (((cell.id >>> 5) & 255) / 255 - 0.5) * 1.3 - 0.8 * (1 - in_)); } }
    return d;
  }
  clear(x: number, y: number, z: number): number { const a = z - 14, p = this.p; if (a > p.top) return a - p.top; if (a < 0) return 0; return Math.max(0, (p.inv[Math.floor(a)]! - this.T.lin(x, y, 0) + this.s.age - 19 - faceMost(this.rock)) / 2.3); }
  height(x: number, y: number, fp: number): number { const d = this.d(x, y, fp); return this.p.at(d, fp) + this.wear(x, y, d, fp); }
  /** Rubble apron, gullied slopes, stones and the swell of the plain, added to the profile. */
  private wear(x: number, y: number, d: number, fp: number, near = true): number {
    const s = this.s.seed, slope = smooth(-40, 10, d) * smooth(this.p.width, this.p.width - 20, d); let h = 0; for (const [l, a] of [[60, 2.2], [22, 0.9], [8, 0.35], [2.5, 0.12], [0.8, 0.04]] as const) { const w = shown(l, fp); if (w > 0) h += w * a * (0.15 + 0.85 * slope) * (Math.abs(flat(x / l, y / l, s + 60 + l)) - 0.8); }
    if (near && fp < 1.5 && !this.buried(x, y)) { floorAt(this.dress.floor!, x, y, this.tilt(x, y), 0, fp); h += open.h; } return h + 1.6 * flat(x / 500, y / 500, s + 59) - 3 * smooth(-30, -200, d) + 5;
  }
  /** Ground hidden under something looser shows none of its stones and washes. */
  protected buried(_x: number, _y: number): boolean { return false; }
  /** Clearance in space: on open ground height over it, at walls how far the point is in front of the bed at its own level. */
  gap(x: number, y: number, z: number, fp: number): number {
    const p = this.p; if (z > this.top + 12) return z - this.top - 10; const d = this.d(x, y, fp), M = faceMost(this.rock), lo = p.at(d - M, 1), hi = p.at(d + M, 1); if (z - 5 > hi + 5) return z - 5 - hi - 3; const p0 = p.at(d, fp); let w = this.wear(x, y, d, fp, false), v = z - w - p0; const t = smooth(3, 8, hi - lo); if (v < 1.6 && v > -0.5 || v > 0 && t > 0 && v < 4) { w = this.wear(x, y, d, fp); v = z - w - p0; } else if (v > 0) v -= 0.8; if (t <= 0 || z - w < lo - 1) return v;
    const q = z - w, i = Math.max(0, Math.min(p.inv.length - 1.001, q)), k = i | 0, r = q > p.top ? 1e3 : p.inv[k]! + (p.inv[k + 1]! - p.inv[k]!) * (i - k) - d - faceOut(this.rock, x, y, q, Math.max(fp, 0.04)); return v * (1 - t) + t * Math.max(Math.min(r, 6) * 1.2, q > p.top ? v : -1e9);
  }
  /** A place on the edge of the flat top nearest to (x, y), and the way the ground falls away, degrees from north. */
  rim(x: number, y: number, back = 6): { x: number; y: number; az: number } {
    let b = 1e9, X = x, Y = y; for (let j = -80; j <= 80; j++) for (let i = -80; i <= 80; i++) { const u = x + i * 16, v = y + j * 16, d = this.d(u, v, 8) - this.p.width - back, q = Math.abs(d) * 20 + Math.hypot(i, j) * 4; if (q < b) { b = q; X = u; Y = v; } }
    const e = 40, gx = this.T.at(X + e, Y, 30) - this.T.at(X - e, Y, 30), gy = this.T.at(X, Y + e, 30) - this.T.at(X, Y - e, 30); return { x: X, y: Y, az: Math.atan2(-gx, -gy) * 180 / Math.PI };
  }
  stones(x: number, y: number): number { const d = this.d(x, y, 2); return 0.5 + 5 * smooth(-60, 5, d) * smooth(this.p.width, 0, d); }
  look(x: number, y: number, z: number, steep: number, fp: number, o: Look): void {
    const s = this.s.seed, sag = 5 * flat(x / 900, y / 900, s + 80), zz = z - 5 + sag, q = this.p.bed(zz + 0.9 * noise(x / 15, y / 15, z / 9, s + 81)), b = q.bed, m = mottle(x, y, 120, fp, s + 82), fine = shown(3, fp) * noise(x / 40, y / 40, zz / 1.1, s + 83), thin = shown(9, fp) * noise(x / 90, y / 90, zz / 4.2, s + 84);
    if (b.kind === 0) { o.put('shale', 1); o.put('redRock', 0.35 + 0.4 * smooth(0.35, 0.75, b.tint + 0.06 * thin)); o.put('sand', 0.12); } else if (b.kind === 1) { o.put('redRock', 1); o.put('sand', 0.5 - 0.45 * b.tint + 0.07 * thin); } else if (b.kind === 2) { o.put('limestone', 1); o.put('redRock', 0.42 + 0.08 * thin); } else o.put('basalt', 1);
    // loose sand and rubble take the colour of what fell
    const loose = smooth(1.05, 0.5, steep); o.put('redRock', 0.6 * loose); o.put('sand', loose * sat(0.42 + 0.2 * m));
    o.mul = 1 + 0.07 * thin + 0.06 * fine + 0.05 * m; o.rough = 0.05 + 0.06 * (1 - loose);
  }
}

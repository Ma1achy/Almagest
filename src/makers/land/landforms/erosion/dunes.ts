// Sand seas: solved dune squares, laid over any area, with wind ripples and the ground between.
import { hash4, noise, sat, smooth } from '../../planet-surfaces/core.ts';
import { type Material } from '../../planet-surfaces/materials.ts';
import { DUSTY, type Ground, type Look, mottle } from '../scene.ts';
import { Sand, type Wind, heaps, scatter } from './sand.ts';
import { keep } from '../store.ts';
import { Tile, own, quilt } from '../tile.ts';

const D = Math.PI / 180, REST = Math.tan(33.5 * D);
export interface Regime { winds: Wind[]; /** first grid: cells a side and their size, m */ n: number; dx: number; start: () => Float32Array; spell: number; /** catch-up length and turns on each grid, every one twice as fine */ stages: [number, number][]; plants?: number }
const one: Wind[] = [{ to: 0, share: 1 }];
export const REGIMES: Record<string, Regime> = {
  transverse: { winds: one, n: 256, dx: 8, start: () => scatter(256, 9, 1, 7), spell: 1, stages: [[8, 5000], [6, 500], [4, 110]] },
  barchan: { winds: one, n: 512, dx: 4, start: () => heaps(512, 4, 42, 10, 5), spell: 1, stages: [[4, 1300], [4, 90]] },
  linear: { winds: [{ to: 55 * D, share: 0.5 }, { to: -55 * D, share: 0.5 }], n: 256, dx: 8, start: () => scatter(256, 4, 2, 7), spell: 60, stages: [[8, 9000], [6, 500], [4, 130]] },
  star: { winds: [90, 210, 330].map(a => ({ to: a * D, share: 1 / 3 })), n: 256, dx: 8, start: () => heaps(256, 8, 24, 27, 5), spell: 200, stages: [[8, 5000], [7, 600], [5, 150]] },
  parabolic: { winds: one, n: 512, dx: 4, start: () => heaps(512, 4, 30, 10, 9), spell: 1, stages: [[4, 1000], [4, 60]], plants: 0.011 },
};
/** The final square. All lengths scale with `size` afterwards: the catch-up length goes with the drag length. */
export function square(name: string): { h: Float32Array; veg: Float32Array | null; n: number; dx: number } {
  const r = REGIMES[name]!, k = 2 ** (r.stages.length - 1), n = r.n * k, a = keep(`dune-${name}`, () => {
    let s = new Sand({ n: r.n, dx: r.dx, winds: r.winds, ls: r.stages[0]![0], threshold: 0.35, spell: r.spell, rest: REST, plants: r.plants }, r.start()); if (r.plants) for (let i = 0; i < s.h.length; i++) s.veg[i] = s.h[i]! < 0.3 ? 1 : 0;
    s.run(r.stages[0]![1]); for (const [ls, t] of r.stages.slice(1)) { s = s.finer(ls); s.run(t); } s.slip(12); const o = new Float32Array(s.h.length * (r.plants ? 2 : 1)); o.set(soften(s.h, s.n)); if (r.plants) o.set(s.veg, s.h.length); return o; });
  return { h: a.subarray(0, n * n), veg: r.plants ? a.subarray(n * n) : null, n, dx: r.dx / k };
}
/** One 1-2-1 pass: crests keep their edge over two cells and stop showing the grid as teeth. */
export function soften(h: Float32Array, n: number): Float32Array { const m = n - 1, t = new Float32Array(n * n), o = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) t[y * n + x] = 0.25 * (h[y * n + ((x - 1) & m)]! + h[y * n + ((x + 1) & m)]!) + 0.5 * h[y * n + x]!; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) o[y * n + x] = 0.25 * (t[((y - 1) & m) * n + x]! + t[((y + 1) & m) * n + x]!) + 0.5 * t[y * n + x]!; return o; }
/** Ripples by the same law, stopped young: long crests with forks. 512 cells, about 20 crests. */
export const ripples = () => { const n = 512; return new Tile(keep('ripples', () => { const s = new Sand({ n, dx: 2, winds: [{ to: 0, share: 1 }], ls: 2, threshold: 0.35, spell: 1, rest: REST }, scatter(n, 6, 0.25, 3, 4)); s.run(260); return s.h; }), n, 2); };
export interface SeaSpec { regime: string; /** stretch of the solved square */ size?: number; /** direction the wind blows to, degrees from east */ turn?: number; sand: [Material, number][]; mul?: number; floor: [Material, number][]; /** ripple crest spacing, m */ ripple?: number; soil?: boolean; seed?: number; /** what grows where plants hold the sand */ green?: [Material, number][] }
export class SandSea implements Ground {
  air?: Ground['air']; t: Tile; v: Tile | null; r: Tile; s: SeaSpec; k: number; c: number; sn: number; top: number; L: number; low = 0; rs: number; seed: number;
  constructor(s: SeaSpec) {
    const q = square(s.regime); this.s = s; if (!s.soil) this.air = DUSTY; this.k = s.size ?? 1; this.t = new Tile(q.h, q.n, q.dx); this.v = q.veg ? new Tile(soften(q.veg, q.n), q.n, q.dx) : null; this.r = ripples(); this.L = q.n * q.dx; this.c = Math.cos((s.turn ?? 0) * D); this.sn = Math.sin((s.turn ?? 0) * D); this.seed = s.seed ?? 5; this.rs = (s.ripple ?? 0.13) / 40;
    let m = 0; for (const x of q.h) if (x > m) m = x; this.top = m * this.k * 1.25 + 8;
  }
  base(x: number, y: number, fp: number): number { let h = 0; for (const [l, a] of [[2600, 2.2], [700, 0.7], [160, 0.18], [30, 0.04]] as const) if (l > 2 * fp) h += a * noise(x / l, y / l, 0.3, this.seed + 40 + l); return h * Math.min(2, this.k) + 4; }
  sand(x: number, y: number, fp: number, map = this.t, size = this.k): number {
    const u = (x * this.c + y * this.sn) / this.k, v = (-x * this.sn + y * this.c) / this.k, L = this.L; quilt(u, v, L * 0.8, this.seed); let s = 0;
    for (let q = 0; q < own.k; q++) s += own.w[q]! * map.at(u + own.x[q]! * L, v + own.y[q]! * L, fp / this.k); return Math.max(0, s) * size;
  }
  height(x: number, y: number, fp: number): number {
    let h = this.sand(x, y, fp); const deep = smooth(0.02, 0.4, h); h += this.base(x, y, fp);
    const w = 40 * this.rs; if (fp < 0.6 * w && deep > 0) h += deep * this.ripple(x, y, fp) * smooth(0.6 * w, 0.25 * w, fp); return h;
  }
  ripple(x: number, y: number, fp: number): number {
    const e = 1.5, z = this.sand(x, y, e), gx = (this.sand(x + e, y, e) - z) / e, gy = (this.sand(x, y + e, e) - z) / e, calm = smooth(0.6, 0.5, Math.hypot(gx, gy)); if (calm <= 0) return 0;
    const k = 1 / this.rs, wl = 300 * this.rs, wx = 4 * this.rs * 40 * 0.13 * noise(x / wl / 0.4, y / wl / 0.4, 0.5, 71), wy = 0.5 * wx, u = (x * this.c + y * this.sn + wx) * k, v = (-x * this.sn + y * this.c + wy) * k * 0.42; return calm * (0.85 + 0.15 * noise(x / 1.7, y / 1.7, 4.5, 73)) * (this.r.at(u, v, fp * k) - 6) * this.rs * 0.62;
  }
  look(x: number, y: number, z: number, steep: number, fp: number, o: Look): void {
    const h = this.sand(x, y, fp), s = this.s, on = smooth(0.0, 0.25, h), m = mottle(x, y, 300, fp, this.seed + 9), f = mottle(x, y, 40, fp, this.seed + 19), p = x * this.c + y * this.sn, r = y * this.c - x * this.sn, st = mottle(0.8 * p / 4 - 0.6 * r, 0.6 * p / 4 + 0.8 * r, 34, fp, this.seed + 21, 1) * 0.6 + 0.6 * mottle(x, y, 22, fp, this.seed + 25, 6, 0.8), gr = mottle(x, y, 0.5, fp, this.seed + 23, 4, 0.9); void z; void hash4;
    for (const [k, q] of s.floor) o.put(k, q); const cover = sat(on + (1 - on) * sat(0.34 + 0.13 * f + 0.17 * st + 0.2 * gr)); for (const [i, [k, q]] of s.sand.entries()) o.put(k, i ? cover * sat(q * (1 + 0.35 * m)) : cover);
    if (this.v && s.green) { const g = sat(this.sand(x, y, fp, this.v, 1)) * (0.62 + 0.3 * mottle(x, y, 9, fp, this.seed + 29, 5, 0.85)); for (const [k, q] of s.green) o.put(k, q * sat(g)); o.rough = 0.02; }
    // coarse dark grains gather on open windward ground, fine bright ones on slip faces
    o.mul = (s.mul ?? 1) * (1 + 0.035 * m + 0.03 * f + 0.05 * smooth(0.5, 0.62, steep)) * (1 - 0.12 * (1 - on)); o.rough = 0.012 + 0.03 * (1 - on); o.soil = !!s.soil;
  }
}

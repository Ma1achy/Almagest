// @ts-nocheck
// The old makers' own text (cloud/buildings 18d744f11, photoreal/tools/objects/planet-land/land.ts): only where it imports from is changed, and what it asked of files. Do not edit; ask it from outside.
// The land maps of one planet: a globe map, then square maps eight times finer each time, on the same sectors and
// cells as the surface pages (a map of level L covers page cell (f, L, i, j)). Each finer map starts from the
// coarser ground, is fed by its rivers, and runs the same erosion law again. Maps of a level are solved in four
// colours, so that a later one takes the finished ground of the earlier ones beside it as given (`before`).
import { type V3, cross, dot, fromSector, len, noise, sector, su, sv, unit, mix, smooth, sat, clamp, hash4 } from '../planet-surfaces/core.ts';
import { type World, prepare } from '../planet-surfaces/worlds.ts';
import { M, Solver, regular, type Net } from './solve.ts';
import { CYCLE, column, fold } from './beds.ts';
import { dexp, dpow } from './det.ts';
import { type Site, breach, envelope, deltas, glaciers, lakes, rivers, scree, shelf } from './shape.ts';
import { type Cone, coneAt, coneShare } from './forms.ts';

/** The sea stood lower while the rivers cut, then rose: valleys near the coast are drowned. m; 120 m on Earth, but silt has filled most. */
export const LOW = -35;
export const CORE = 512, APRON = 96, SIDE = CORE + 2 * APRON, LEVELS = [3, 6, 9, 12], BLEND = 30;
/** Cells of a finished neighbour kept as they are, counted from the join into this map: past the blend and the cubic read. */
export const GIVEN = 40;
/** Beyond them the neighbour's ground is where this map starts from, fading over this many cells. */
const LEAD = 48;
export interface Inputs { base: number; ksn: number; strain: number; along: number; run: number; T: number; crystal: number; arid: number }
/** What the land worker needs to know of a planet at a place, smooth over tens of km. */
export interface Source { w: World; R: number; seed: number; sea: boolean; gscale: number; /** K per m */ lapse: number; /** how much colder the ice age was, K */ cooling: number; /** volcanoes, raised on the first two levels and worn with the rest */ cones: Cone[]; at(d: V3, o: Inputs): void }
export interface Map2 {
  level: number; f: number; i: number; j: number; dx: number; n: number; step: number; u0: number; v0: number;   // sector coordinate of cell (0, 0)
  h: Float32Array; A: Float32Array; rec: Int32Array; U: Float32Array; water: Float32Array; /** 1 on the channels of a delta, for finer maps to dig */ arm: Float32Array; ice: Float32Array; fresh: Float32Array; /** ice carried by the drainage tree in the ice age and today, m3 a year; levels 6 and 9 */ past: Float32Array; now: Float32Array; seconds: number;
}
export type Key = [number, number, number, number];
/** Place in the order of solving. Edge neighbours always differ. At every corner of the grid the four colours meet and colour 0 rules:
 *  1 and 2 both copy it there, so they agree without waiting for each other, and no map needs more than the 3 x 3 block about it. */
export const colour = (i: number, j: number) => (i & 1) | (j & 1) << 1;
/** Neighbours that must be finished first. */
export const before = ([L, f, i, j]: Key): Key[] => { const top = 2 ** L - 1, o: Key[] = []; if (i & 1) { o.push([L, f, i - 1, j]); if (i < top) o.push([L, f, i + 1, j]); } if (j & 1) { o.push([L, f, i, j - 1]); if (j < top) o.push([L, f, i, j + 1]); } return o; };
/** Coarser maps a map reads: under its frame and the blend about it. */
export const above = ([L, f, i, j]: Key): Key[] => { if (L <= LEVELS[0]!) return []; const top = 2 ** (L - 3) - 1, o: Key[] = [], at = (k: number) => [...new Set([-1, 0, 1].map(e => clamp((k + (e ? e * 0.95 : 0)) / 8 + (e > 0 ? 0.0625 : 0), 0, top + 0.999) | 0))]; for (const b of at(j)) for (const a of at(i)) o.push([L - 3, f, a, b]); return o; };
/** Everything a set of maps rests on, itself included, in an order in which it can be made. */
export function closure(keys: Key[]): Key[] { const m = new Map<string, Key>(), add = (k: Key) => { const q = k.join('-'); if (m.has(q)) return; m.set(q, k); for (const n of above(k)) add(n); for (const n of before(k)) add(n); }; keys.forEach(add); return [...m.values()].sort((a, b) => a[0] - b[0] || colour(a[2], a[3]) - colour(b[2], b[3])); }
const BLANK = (): Inputs => ({ base: 0, ksn: 0, strain: 0, along: 0, run: 1, T: 288, crystal: 0, arid: 0 });

const KEYS = Object.keys(BLANK()) as (keyof Inputs)[];

/** Where a map of cell size d is read: a little beside the place, by a smooth amount, so its square river steps become
 *  curves. The finer map starts from this reading and the renderer uses it too, so the two agree. m, along u (k = 0) or v. */
export const bend = (p: V3, k: number, d: number, seed: number) => 0.62 * d * noise(p[0] / (9 * d), p[1] / (9 * d), p[2] / (9 * d), seed + 50 + k) + 0.4 * d * noise(p[0] / (3.7 * d), p[1] / (3.7 * d), p[2] / (3.7 * d), seed + 52 + k);

/** Uplift structure inside a belt: thrust sheets side by side, cut into blocks. Mean about 1. */
export function structure(p: V3, q: Inputs, seed: number, dx: number): number {
  let v = 1; const s = q.strain, on = (l: number) => smooth(1.5, 4, l / dx);
  if (s > 0.02) { const f = 1 / 1.3e5, w = q.along / 23000 + 0.8 * noise(p[0] * f, p[1] * f, p[2] * f, seed + 31), t = w - Math.floor(w); v += on(23000) * s * 0.55 * (t < 0.3 ? t / 0.3 * 2 - 1 : 1 - (t - 0.3) / 0.7 * 2); }
  for (const [l, a] of [[60000, 0.35], [17000, 0.3], [5200, 0.2]] as const) { const k = on(l); if (k > 0) v += k * a * noise(p[0] / l, p[1] / l, p[2] / l, seed + 32 + (l & 7)); }
  return Math.max(v, 0.12);
}

export interface Keep { has(k: string): boolean; get(k: string): Map2 | null; put(k: string, m: Map2): void; once(k: string, make: () => Float32Array[]): Float32Array[] }
/** Unevenness to start from: about the drop across one cell at balance. */
const rough = (U: number, d: number) => Math.min(0.35 * U * dpow(d, 1 - 2 * M), 0.12 * d);
/** How much the mean height of land gains when cells of side d are resolved eight times finer: the ground between the
 *  streams that a coarse cell cannot hold. Fitted to free runs of the solver, capped by slopes that fail. */
export const unseen = (U: number, d: number) => Math.min(3.2 * U, 0.12 * d);
/** All of it, for ground drawn from a map of cell size dx. */
export const hidden = (U: number, dx: number, level: number) => { let s = 0; for (let l = level, d = dx; l < LEVELS[LEVELS.length - 1]!; l += 3, d /= 8) s += unseen(U, d); return s; };
/** Mean over a square of side 2 r + 1, twice (close to a smooth bell). */
export function blur(a: Float64Array, w: number, r: number): Float64Array {
  let s = a; for (let q = 0; q < 2; q++) for (let ax = 0; ax < 2; ax++) { const t = new Float64Array(a.length), st = ax ? w : 1, so = ax ? 1 : w; for (let o = 0; o < w; o++) { let v = 0; const b = o * so; for (let i = -r; i <= r; i++) v += s[b + clamp(i, 0, w - 1) * st]!; for (let i = 0; i < w; i++) { t[b + i * st] = v / (2 * r + 1); v += s[b + Math.min(w - 1, i + r + 1) * st]! - s[b + Math.max(0, i - r) * st]!; } } s = t; }
  return s;
}
/** Milliseconds spent, by stage; filled as maps are made. */
export const stage: Record<string, number> = {};
let clock = 0; const tick = (k: string) => { const t = performance.now(); if (k) stage[k] = (stage[k] ?? 0) + t - clock; clock = t; };
export class Land {
  keep = 80; s: Source; maps = new Map<string, Map2>(); globe: Globe; log: (t: string) => void;
  store: Keep | null;
  constructor(s: Source, N = 384, log: (t: string) => void = () => {}, store: Keep | null = null) { this.s = s; this.log = log; this.store = store; this.globe = new Globe(s, N, log, store); }

  private nodes = new Map<number, Inputs>(); private out: Inputs = BLANK();
  /** Inputs at a place, linear between nodes about 1.5 km apart. The answer is overwritten by the next call. */
  inputs(d: V3): Inputs {
    const K = Math.max(8, Math.round(this.s.R / 1500)), f = sector(d), x = (su + 1) * K, y = (sv + 1) * K, i = Math.floor(x), j = Math.floor(y), p = x - i, q = y - j, o = this.out, R = this.s.R;
    const node = (a: number, b: number): Inputs => { const k = ((b * 65536 + a) * 8) + f; let n = this.nodes.get(k); if (!n) { n = BLANK(); let u = a / K - 1, v = b / K - 1; const r = u * u + v * v; if (r > 0.97) { const z = Math.sqrt(0.97 / r); u *= z; v *= z; } this.s.at(fromSector(f, u, v), n); if (this.nodes.size > 60000) this.nodes.clear(); this.nodes.set(k, n); } return n; };
    const A = node(i, j), B = node(i + 1, j), C = node(i, j + 1), D = node(i + 1, j + 1); void R; for (const k of KEYS) o[k] = (A[k] * (1 - p) + B[k] * p) * (1 - q) + (C[k] * (1 - p) + D[k] * p) * q; return o;
  }

  map(L: number, f: number, i: number, j: number): Map2 {
    const k = `${L}-${f}-${i}-${j}`; let m = this.maps.get(k); if (m) return m;
    if (!this.store?.has(k)) for (const q of [...above([L, f, i, j]), ...before([L, f, i, j])]) this.map(...q);      // what it rests on comes before its lock is taken
    m = this.store?.get(k) ?? undefined; if (!m) { m = this.make(L, f, i, j); this.store?.put(k, m); }
    if (this.maps.size >= this.keep) for (const q of this.maps.keys()) { this.maps.delete(q); break; }
    this.maps.set(k, m); return m;
  }
  /** The maps of level L that hold a place, with weights that sum to one; neighbours cross over 2 BLEND cells. Reused arrays. */
  readonly at4 = { n: 0, m: [] as Map2[], w: [0, 0, 0, 0], x: [0, 0, 0, 0], y: [0, 0, 0, 0], /** share of this level left near the edge of a cube sector */ edge: 1 };
  hold(L: number, f: number, u: number, v: number): Land['at4'] {
    const o = this.at4, s = 2 ** L * CORE / 2, x = (u + 1) * s, y = (v + 1) * s, top = 2 ** L - 1, i = clamp(Math.floor(x / CORE), 0, top), j = clamp(Math.floor(y / CORE), 0, top), X = x - i * CORE, Y = y - j * CORE, B = BLEND;
    const ax = X < B && i > 0 ? -1 : X > CORE - B && i < top ? 1 : 0, ay = Y < B && j > 0 ? -1 : Y > CORE - B && j < top ? 1 : 0, wx = ax < 0 ? smooth(B, -B, X) : ax ? smooth(CORE - B, CORE + B, X) : 0, wy = ay < 0 ? smooth(B, -B, Y) : ay ? smooth(CORE - B, CORE + B, Y) : 0; let n = 0;
    for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) { const w = (a ? wx : 1 - wx) * (b ? wy : 1 - wy); if (w <= 0) continue; this.map(L, f, i + (a ? ax : 0), j + (b ? ay : 0)); }      // making a map asks here again: fetch first, then fill
    for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) { const w = (a ? wx : 1 - wx) * (b ? wy : 1 - wy); if (w <= 0) continue; o.m[n] = this.map(L, f, i + (a ? ax : 0), j + (b ? ay : 0)); o.w[n] = w; o.x[n] = X - (a ? ax * CORE : 0) + APRON - 0.5; o.y[n] = Y - (b ? ay * CORE : 0) + APRON - 0.5; n++; }
    o.n = n; const lead = Math.sqrt(Math.max(0, 1 - u * u - v * v)); o.edge = smooth(-2, 2 * B, (lead - Math.max(Math.abs(u), Math.abs(v))) * s); return o;
  }
  /** One continuous height for level L over the whole planet: level L where it can be, its parent along sector edges. */
  field(L: number, f: number, u: number, v: number): number {
    if (L < LEVELS[0]!) return this.globe.height(fromSector(f, u, v));
    const o = this.hold(L, f, u, v), e = o.edge; let h = 0; if (e > 0) for (let k = 0; k < o.n; k++) h += o.w[k]! * spline(o.m[k]!.h, SIDE, o.x[k]!, o.y[k]!); return e >= 1 ? h : e * h + (1 - e) * this.field(L - 3, f, u, v);
  }
  private make(L: number, f: number, i: number, j: number): Map2 {
    const t0 = performance.now(), { s } = this, n = SIDE, step = 2 / (2 ** L * CORE), u0 = -1 + (i * CORE - APRON + 0.5) * step, v0 = -1 + (j * CORE - APRON + 0.5) * step, R = s.R, dx0 = step * R, sd = s.seed;
    const dir = (x: number, y: number): V3 => { let u = u0 + x * step, v = v0 + y * step; const q = u * u + v * v; if (q > 0.97) { const k = Math.sqrt(0.97 / q); u *= k; v *= k; } return fromSector(f, u, v); };
    const mid = dir(n / 2, n / 2), ex = dir(n / 2 + 1, n / 2), ey = dir(n / 2, n / 2 + 1), E: V3 = [(ex[0] - mid[0]) * R, (ex[1] - mid[1]) * R, (ex[2] - mid[2]) * R], Y: V3 = [(ey[0] - mid[0]) * R, (ey[1] - mid[1]) * R, (ey[2] - mid[2]) * R];
    const metric = (a: number, b: number) => len([E[0] * a + Y[0] * b, E[1] * a + Y[1] * b, E[2] * a + Y[2] * b]), cr = cross(E, Y), cell = len(cr), dx = Math.sqrt(cell);
    const parent = L > LEVELS[0]! ? this.map(L - 3, f, i >> 3, j >> 3) : null;
    tick('');
    // finished neighbours: `own` says which of them owns a cell of this frame, `away` how many cells lie between it and theirs
    const beside = before([L, f, i, j]).map(k => ({ m: this.map(...k), ox: (k[2] - i) * CORE, oy: (k[3] - j) * CORE })), own = new Int8Array(n * n).fill(-1), away = new Float32Array(n * n).fill(1e9), lead = new Int8Array(n * n).fill(-1);
    beside.forEach((b, q) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const z = b.ox < 0 ? x - APRON - GIVEN : b.ox > 0 ? n - 1 - APRON - GIVEN - x : b.oy < 0 ? y - APRON - GIVEN : n - 1 - APRON - GIVEN - y, c = y * n + x; if (z < 0 && own[c]! < 0) own[c] = q; if (z < away[c]!) { away[c] = Math.max(z + 1, 0); lead[c] = q; } } });
    const theirs = (c: number, q = own[c]!) => { const b = beside[q]!; return (((c / n) | 0) - b.oy) * n + (c % n) - b.ox; }, inside = (c: number, q: number) => { const b = beside[q]!, x = c % n - b.ox, y = ((c / n) | 0) - b.oy; return x >= 3 && y >= 3 && x < n - 3 && y < n - 3; };
    // smooth inputs on a coarse grid
    const G = 16, m = n / G + 1, inp: Inputs[] = []; for (let b = 0; b < m; b++) for (let a = 0; a < m; a++) { const o = BLANK(); s.at(dir(a * G, b * G), o); inp.push(o); }
    const o = BLANK(), keys = Object.keys(o) as (keyof Inputs)[], read = (x: number, y: number) => { const a = Math.min(x / G, m - 1.001), b = Math.min(y / G, m - 1.001), ia = a | 0, ib = b | 0, p = a - ia, q = b - ib, A = inp[ib * m + ia]!, B = inp[ib * m + ia + 1]!, C = inp[ib * m + m + ia]!, D = inp[ib * m + m + ia + 1]!; for (const k of keys) o[k] = (A[k] * (1 - p) + B[k] * p) * (1 - q) + (C[k] * (1 - p) + D[k] * p) * q; };
    // bent coordinates into the coarser map, so its square river steps become curves
    const pdx = dx0 * 8, wob = (p: V3, k: number) => bend(p, k, pdx, sd);
    const wa = new Float32Array(n * n), wb = new Float32Array(n * n), from = (x: number, y: number, d: V3): number => {
      const p: V3 = [d[0] * R, d[1] * R, d[2] * R], a = wob(p, 0) / dx0, b = wob(p, 1) / dx0; wa[y * n + x] = a; wb[y * n + x] = b;
return parent ? this.field(L - 3, f, u0 + (x + a) * step, v0 + (y + b) * step) : this.globe.height(dir(x + a, y + b));
    };
    const wide = 0.75 * n * dx, cones = s.cones.filter(k => len([k.c[0] - mid[0] * R, k.c[1] - mid[1] * R, k.c[2] - mid[2] * R]) < 1.3 * k.r + wide + 3 * pdx);
    const N = n * n, h0 = new Float64Array(N), U1 = new Float32Array(N), K1 = new Float32Array(N), run1 = new Float32Array(N), kap1 = new Float32Array(N), lim1 = new Float32Array(N), fold1 = new Float32Array(N), beds1 = new Float32Array(N);
    let anyStrain = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const c = y * n + x, d = dir(x, y), p: V3 = [d[0] * R, d[1] * R, d[2] * R]; read(x, y); let h = from(x, y, d); const vol = cones.length ? coneShare(cones, p) : 0; if (vol > 0 && L <= 6) { h += coneAt(cones, p, dx); if (parent) { const q = dir(x + wa[c]!, y + wb[c]!); h -= coneAt(cones, [q[0] * R, q[1] * R, q[2] * R], pdx); } } if (vol > 0) { o.ksn += 60 * vol; o.crystal = Math.max(o.crystal, vol); o.strain *= 1 - vol; }
      h0[c] = h; U1[c] = o.ksn * structure(p, o, sd, dx); anyStrain = Math.max(anyStrain, o.strain);
      const l1 = 5 * dx, l2 = 14 * dx; K1[c] = dexp(0.45 * noise(p[0] / l1, p[1] / l1, p[2] / l1, sd + 60) + 0.35 * noise(p[0] / l2, p[1] / l2, p[2] / l2, sd + 61)); run1[c] = Math.max(o.run, 0.02) * cell;
      kap1[c] = 15000 * mix(1, 0.04, o.arid) * smooth(262, 276, o.T - 0.0065 * h + 6) + 350; lim1[c] = mix(0.72, 1.05, sat(o.crystal + 0.5 * o.arid)) * (1 + 0.2 * noise(p[0] / l2, p[1] / l2, p[2] / l2, sd + 62) + 0.12 * noise(p[0] / l1, p[1] / l1, p[2] / l1, sd + 63));
      if (L > 6) { const past = -5.5 + s.cooling, warm = o.T - 273.15 - s.lapse * h, g = 1 - 0.75 * smooth(past + 4, past, warm); U1[c]! *= g; K1[c]! *= g; kap1[c]! *= g; }
      fold1[c] = fold(p, o.along, o.strain, sd); beds1[c] = 1 - o.crystal;
    }
    // rivers that enter from the coarser map
    const inflow = new Float64Array(N), load = new Float64Array(N), icePast = new Float64Array(N), iceNow = new Float64Array(N);
    const enter = (x: number, y: number, A: number, Q: number, i0 = 0, i1 = 0) => { let xi = Math.round(x), yi = Math.round(y); if (xi < 3 || yi < 3 || xi > n - 4 || yi > n - 4) return; let b = -1, z = 1e30; for (let q = -5; q <= 5; q++) for (let p = -5; p <= 5; p++) { const X = xi + p, Y = yi + q; if (X < 2 || Y < 2 || X > n - 3 || Y > n - 3 || own[Y * n + X]! >= 0) continue; const v = h0[Y * n + X]!; if (v < z) { z = v; b = Y * n + X; } } if (b >= 0) { gates.push([b % n, (b / n) | 0, A]); inflow[b]! += A; load[b]! += Q; icePast[b]! += i0; iceNow[b]! += i1; } };
    const goal = h0.slice(); for (let c = 0; c < N; c++) goal[c] = goal[c]! + unseen(U1[c]!, dx * 8) * smooth(0, 60, goal[c]!);                                   // broad heights to keep
    // The coarser map's rivers: those crossing the frame bring their water, and all of them are pressed into the start
    // surface as shallow valleys, so that this map's rivers take the same way.
    const trunk = new Float64Array(N).fill(1e16), press = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => { const l = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) + 1; if (l > 4 * n) return; for (let t = 0; t <= l; t++) { const x = Math.round(x0 + (x1 - x0) * t / l), y = Math.round(y0 + (y1 - y0) * t / l); if (x < 0 || y < 0 || x >= n || y >= n) continue; const c = y * n + x; trunk[c] = Math.min(trunk[c]!, z0 + (z1 - z0) * t / l); } }, inn = (a: number, b: number) => a > 5 && b > 5 && a < n - 6 && b < n - 6, near = (a: number, b: number) => a > -n / 4 && b > -n / 4 && a < 1.25 * n && b < 1.25 * n;
    const gates: [number, number, number][] = []; let outs: [number, number, number][] = [];                       // where the coarser map's water leaves this one
    const link = (cx: number, cy: number, rx: number, ry: number, zc: number, zr: number, A: number, Um: number, big: boolean, i0 = 0, i1 = 0) => {
      if (!near(cx, cy) && !near(rx, ry)) return; const un = (x: number, y: number): [number, number] => { const d = dir(x, y), p: V3 = [d[0] * R, d[1] * R, d[2] * R]; return [x - wob(p, 0) / dx0, y - wob(p, 1) / dx0]; }, a = un(cx, cy), b = un(rx, ry);
      if (big) press(a[0], a[1], zc, b[0], b[1], Math.min(zc, zr)); if (!inn(a[0], a[1]) && inn(b[0], b[1])) enter(b[0], b[1], A, A * Um, i0, i1);      // tested after the bend, or rivers fall between the two frames
      if (big && inn(a[0], a[1]) && !inn(b[0], b[1])) for (let t = 0; t < 4 * n; t++) { const l = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), 1e-6), x = a[0] + (b[0] - a[0]) * t / l, y = a[1] + (b[1] - a[1]) * t / l; if (x <= 1.5 || y <= 1.5 || x >= n - 2.5 || y >= n - 2.5) { const X = clamp(Math.round(x), 1, n - 2), Y = clamp(Math.round(y), 1, n - 2); outs.push([Y * n + X, mix(zc, Math.min(zr, zc), Math.min(1, t / l)), A]); break; } }
    };
    if (parent) {
      // every coarse cell speaks for the map whose core it lies in, so two neighbours here hear of the same rivers
      const S = 2 ** (L - 3) * CORE / 2, lo = (z: number) => Math.floor((z + 1) * S) - 3, w = Math.ceil(n / 8) + 6, gx = lo(u0), gy = lo(v0), max = 2 ** (L - 3) * CORE, many = 40 * parent.dx * parent.dx;
      for (let b = Math.max(1, gy); b < Math.min(max - 1, gy + w); b++) for (let a = Math.max(1, gx); a < Math.min(max - 1, gx + w); a++) {
        const P = this.map(L - 3, f, Math.floor(a / CORE), Math.floor(b / CORE)), c = (b - P.j * CORE + APRON) * SIDE + a - P.i * CORE + APRON, r = P.rec[c]!; if (r === c) continue; const X = (q: number) => ((P.u0 + (q % SIDE) * P.step) - u0) / step, Yy = (q: number) => ((P.v0 + ((q / SIDE) | 0) * P.step) - v0) / step; link(X(c), Yy(c), X(r), Yy(r), P.h[c]!, P.h[r]!, P.A[c]!, P.U[c]!, P.A[c]! > many, P.past[c]!, P.now[c]!); }
    } else this.globe.feed(f, u0, v0, step, link);
    // The neighbours' word comes first: their cells keep their height and the way they drain, and near the join this map starts
    // from their ground, rivers and divides alike. Water they bring from beyond this frame enters where it does in their map.
    outs = outs.filter(([c]) => own[c]! < 0); const minor = 40 * dx * dx * 64, held0 = new Int32Array(beside.length ? N : 0), run0 = (c: number) => run1[c]!;
    if (beside.length) {
      for (let c = 0; c < N; c++) if (lead[c]! >= 0 && away[c]! < LEAD && inside(c, lead[c]!)) { const t = theirs(c, lead[c]!), P = beside[lead[c]!]!.m; trunk[c] = P.A[t]! > minor && P.h[t]! > 0 ? P.h[t]! : 1e16; }
      const more = new Float64Array(N); for (let c = 0; c < N; c++) { const q = own[c]!; if (q < 0) continue; const P = beside[q]!.m, t = theirs(c), r = P.rec[t]!, X = c % n + r % n - t % n, Y = ((c / n) | 0) + ((r / n) | 0) - ((t / n) | 0); held0[c] = r === t || X < 0 || Y < 0 || X >= n || Y >= n ? c : Y * n + X; more[c]! += P.A[t]! - run0(c); }
      for (let q = 0; q < beside.length; q++) { const P = beside[q]!.m, b = beside[q]!; for (let y = Math.max(0, b.oy); y < Math.min(n, n + b.oy); y++) for (let x = Math.max(0, b.ox); x < Math.min(n, n + b.ox); x++) { const c = y * n + x, t = theirs(c, q), r = P.rec[t]!; if (r === t) continue; const X = x + r % n - t % n, Y = y + ((r / n) | 0) - ((t / n) | 0); if (X < 0 || Y < 0 || X >= n || Y >= n) continue; if (own[Y * n + X] === q) more[Y * n + X]! -= P.A[t]!; } }
      for (let c = 0; c < N; c++) if (own[c]! >= 0 && more[c]! > run0(c)) { const P = beside[own[c]!]!.m, t = theirs(c); inflow[c] = more[c]!; load[c] = more[c]! * P.U[t]!; }
    }
    // main divides of the coarser map: ground on either side of one belongs to different ways out, and water may not change sides
    let side: Int32Array | null = null;
    if (parent) {
      const S = 2 ** (L - 3) * CORE / 2, gx = Math.floor((u0 + 1) * S) - 6, gy = Math.floor((v0 + 1) * S) - 6, w = Math.ceil(n / 8) + 13, max = 2 ** (L - 3) * CORE, to = new Int32Array(w * w).fill(-1), out = new Int32Array(w * w), size = new Int32Array(w * w), order: number[] = [];
      for (let b = 0; b < w; b++) for (let a = 0; a < w; a++) { const X = gx + a, Y = gy + b; if (X < 1 || Y < 1 || X >= max - 1 || Y >= max - 1) continue; const P = this.map(L - 3, f, Math.floor(X / CORE), Math.floor(Y / CORE)), c = (Y - P.j * CORE + APRON) * SIDE + X - P.i * CORE + APRON, r = P.rec[c]!, k = b * w + a; if (P.h[c]! <= 0) continue; if (r === c) { to[k] = k; continue; } const A = a + r % SIDE - c % SIDE, B = b + ((r / SIDE) | 0) - ((c / SIDE) | 0), fx = (A + gx - (u0 + 1) * S) * 8, fy = (B + gy - (v0 + 1) * S) * 8; to[k] = A < 0 || B < 0 || A >= w || B >= w || fx < 0 || fy < 0 || fx > n || fy > n || P.h[r]! <= 0 ? k : B * w + A; }
      for (let k = 0; k < w * w; k++) { if (to[k]! < 0) continue; let e = k; order.length = 0; while (!out[e] && to[e] !== e && to[e]! >= 0 && order.length < w * w) { order.push(e); e = to[e]!; } const o = out[e]! || e + 1; out[e] = o; for (const q of order) out[q] = o; } for (let k = 0; k < w * w; k++) if (out[k]) size[out[k]! - 1]!++;
      for (let k = 0; k < w * w; k++) if (out[k] && size[out[k]! - 1]! < 40) out[k] = 0;
      side = new Int32Array(N); const wt = (t: number, k: number) => k === 0 ? (1 - t) ** 3 : k === 1 ? 3 * t * t * t - 6 * t * t + 4 : k === 2 ? -3 * t * t * t + 3 * t * t + 3 * t + 1 : t * t * t, id = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], sum = id.slice();
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const c = y * n + x, X = clamp((u0 + (x + wa[c]!) * step + 1) * S - 0.5 - gx, 1, w - 2.01), Y = clamp((v0 + (y + wb[c]!) * step + 1) * S - 0.5 - gy, 1, w - 2.01), a = X | 0, b = Y | 0, o = b * w + a, q = out[o]!; if (q === out[o + 1] && q === out[o + w] && q === out[o + w + 1]) { side[c] = q; continue; } let m = 0, best = 0; for (let j2 = 0; j2 < 4; j2++) for (let i2 = 0; i2 < 4; i2++) { const l = out[(b + j2 - 1) * w + a + i2 - 1]!, v = wt(X - a, i2) * wt(Y - b, j2); let z = 0; while (z < m && id[z] !== l) z++; if (z === m) { id[m] = l; sum[m++] = 0; } sum[z]! += v; } for (let z = 1; z < m; z++) if (sum[z]! > sum[best]!) best = z; side[c] = id[best]!; }
      // a divide is held only for ground whose way out exists in this map; else it would be shut in, and silt up to its pass
      const open = new Set<number>(); for (let k = 0; k < w * w; k++) if (out[k] === k + 1) { const X = gx + k % w, Y = gy + ((k / w) | 0); if (X < 1 || Y < 1 || X >= max - 1 || Y >= max - 1) continue; const P = this.map(L - 3, f, Math.floor(X / CORE), Math.floor(Y / CORE)), c = (Y - P.j * CORE + APRON) * SIDE + X - P.i * CORE + APRON; if (s.sea && P.h[P.rec[c]!]! <= 0) open.add(k + 1); }
      for (const [c] of outs) { const x = c % n, y = (c / n) | 0, count = new Map<number, number>(); for (let b = -9; b <= 9; b++) for (let a = -9; a <= 9; a++) if (x + a >= 0 && y + b >= 0 && x + a < n && y + b < n) { const l = side[(y + b) * n + x + a]!; count.set(l, (count.get(l) ?? 0) + 1); } let l = 0, m = 0; for (const [q, v] of count) if (v > m) { m = v; l = q; } open.add(l); }
      for (let c = 0; c < N; c++) if (!open.has(side[c]!)) side[c] = 0;
    }
    { const e = envelope(trunk, n, n, 0.004 / (8 * dx), metric(1, 0), metric(0, 1)), lowest = s.sea && L > 6 ? 0.2 : -1e9; for (let c = 0; c < N; c++) if (h0[c]! > (s.sea ? (L > 6 ? 0 : LOW) : -1e9) && e[c]! < h0[c]!) h0[c] = Math.max(e[c]!, lowest); }
    const near2 = new Float64Array(N); if (beside.length) for (let c = 0; c < N; c++) { const q = own[c]! >= 0 ? own[c]! : lead[c]!; if (q < 0 || away[c]! >= LEAD || own[c]! < 0 && !inside(c, q)) continue; const z = beside[q]!.m.h[theirs(c, q)]!, w = own[c]! >= 0 ? 1 : smooth(LEAD, 0, away[c]!); near2[c] = z; h0[c] = mix(h0[c]!, z, w); goal[c] = mix(goal[c]!, z, w); }
    // On the coarser grids inside the map a block drains the way its largest stream does when it leaves the block for good. Water only grows on the way, so no ring can close.
    const given = (q: number, w: number) => {
      const best = new Int32Array(w * w).fill(-1), to = new Int32Array(w * w).fill(-1), of = (c: number) => ((c / n / q) | 0) * w + ((c % n) / q | 0), Ao = (c: number) => beside[own[c]!]!.m.A[theirs(c)]!;
      for (let c = 0; c < N; c++) if (own[c]! >= 0) { const k = of(c); if (best[k]! < 0 || Ao(c) > Ao(best[k]!)) best[k] = c; }
      for (let k = 0; k < w * w; k++) { let c = best[k]!; if (c < 0) continue; let next = k; for (let g = 0; g < 40 * q; g++) { if (own[c]! < 0) break; const r = held0[c]!; if (r === c) break; if (of(c) === k && of(r) !== k) next = of(r); else if (of(r) === k) next = k; c = r; } to[k] = next; }
      return { best, to };
    };
    tick('start');
    // delta channels of the coarser map become channels here: a line one cell wide there, smoothed, cut at 0.4 of its height
    if (parent && s.sea && L > 6 && parent.level === 6) for (let c = 0; c < N; c++) { if (h0[c]! > 8 || own[c]! >= 0) continue; const x = c % n, y = (c / n) | 0, d = dir(x, y), p: V3 = [d[0] * R, d[1] * R, d[2] * R], z = 4.2 * pdx, more = (e: number) => 0.75 * pdx * noise(p[0] / z, p[1] / z, p[2] / z, sd + 58 + e), q = this.hold(6, f, u0 + x * step + (wob(p, 0) + more(0)) / R, v0 + y * step + (wob(p, 1) + more(1)) / R); let k = 0; for (let a = 0; a < q.n; a++) k += q.w[a]! * spline(q.m[a]!.arm, SIDE, q.x[a]!, q.y[a]!); if (k > 0.36) h0[c] = Math.min(h0[c]!, -0.4 - 5 * smooth(0.36, 0.6, k)); else if (k > 0.05 && h0[c]! > -1.5 && h0[c]! < 0.6) h0[c] = 0.6; }
    // A river must not slip out by a side door: outlets near its entry that belong to far smaller streams are shut.
    outs = outs.filter(([c, , A]) => !gates.some(([x, y, B]) => B > 1.5 * A && Math.max(Math.abs(x - c % n), Math.abs(y - ((c / n) | 0))) < (B > 30 * A ? 260 : 90)));
    const col = column(sd), bedOn = smooth(200, 60, dx);
    const low = L <= 6 ? LOW : 0; let W = 0, h = h0, sol: Solver | null = null;
    // coarse to fine inside the map: long rivers settle on the small grids
    const plan: [number, number, number][] = parent ? [[4, 8, 1.5], [2, 6, 1], [1, L >= 12 ? 9 : 7, L >= 12 ? 0.5 : 1]] : [[4, 14, 3], [2, 8, 2], [1, 7, 1.5]];
    let last: Float64Array | null = null;
    for (const [q, it, dt] of plan) {
      const w = n / q, T = w * w, hh = new Float64Array(T), U = new Float32Array(T), K = new Float32Array(T), run = new Float32Array(T), kap = new Float32Array(T), lim = new Float32Array(T), fo = new Float32Array(T), be = new Float32Array(T), go = new Float64Array(T), fix = new Uint8Array(T), fl = new Float64Array(T), lo = new Float64Array(T), kept = beside.length ? given(q, w) : null, held = kept?.to, part = side ? new Int32Array(T) : undefined;
      for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
        const c = y * w + x; let a = 0, b = 0, e = 0, g = 0, k = 0, l = 0, z = 0, zz = 0; for (let Y2 = 0; Y2 < q; Y2++) for (let X2 = 0; X2 < q; X2++) { const t = (y * q + Y2) * n + x * q + X2; a += h0[t]!; b += U1[t]!; e += K1[t]!; g += run1[t]!; k += kap1[t]!; l += lim1[t]!; z += fold1[t]!; zz += beds1[t]!; go[c]! += goal[t]!; fl[c]! += inflow[t]!; lo[c]! += load[t]!; }
        const v = 1 / (q * q); go[c]! *= v; hh[c] = a * v; U[c] = b * v; K[c] = e * v; run[c] = g; kap[c] = k * v; lim[c] = l * v; fo[c] = z * v; be[c] = zz * v;
        const edge = !x || !y || x === w - 1 || y === w - 1; if (part) part[c] = side![(y * q + (q >> 1)) * n + x * q + (q >> 1)]!; if (kept && kept.best[c]! >= 0) { const m = kept.best[c]!, P = beside[own[m]!]!.m, t = theirs(m); if (P.A[t]! > minor) hh[c] = P.h[t]!; fix[c] = held![c] === c || s.sea && hh[c]! <= low ? 1 : 3; continue; } fix[c] = edge ? 2 : s.sea && hh[c]! <= low ? 1 : 0;
        if (last && !fix[c]) { const d = dir(x * q + q / 2, y * q + q / 2), l = 3 * dx * q; hh[c] = spline(last, W, (x - 0.5) / 2, (y - 0.5) / 2) + rough(U[c]!, dx * q) * 0.5 * noise(d[0] * R / l, d[1] * R / l, d[2] * R / l, sd + 70 + q); const m0 = (y * q + (q >> 1)) * n + x * q + (q >> 1); if (beside.length && away[m0]! < LEAD && near2[m0]) hh[c] = mix(hh[c]!, h0[m0]!, smooth(LEAD, 0, away[m0]!)); if (s.sea && hh[c]! < low + 0.3) hh[c] = low + 0.3; }
        else if (!edge && !fix[c]) { const d = dir(x * q, y * q), l = 4 * dx * q; hh[c]! += rough(U[c]!, dx * q) * noise(d[0] * R / l, d[1] * R / l, d[2] * R / l, sd + 71); if (s.sea && hh[c]! < low + 0.3) hh[c] = low + 0.3; }
      }
      for (const [c, z] of outs) { const x = clamp(Math.floor(c % n / q), 1, w - 2), y = clamp(Math.floor(((c / n) | 0) / q), 1, w - 2), t = y * w + x; if (fix[t] === 1 && hh[t]! <= low || fix[t] === 3) continue; hh[t] = fix[t] === 1 ? Math.min(hh[t]!, z) : z; fix[t] = 1; }
      if (!fix.includes(1)) { let b = w + 1; for (let k = 1; k < w - 1; k++) for (const c of [w + k, (w - 2) * w + k, k * w + 1, k * w + w - 2]) if (hh[c]! < hh[b]!) b = c; fix[b] = 1; }
      const net = regular(w, w, (a, b) => metric(a, b) * q), bed = bedOn > 0 ? (c: number, z: number) => { const t = be[c]! * bedOn; if (t <= 0) return 1; let y = Math.floor(z - fo[c]!) % CYCLE; if (y < 0) y += CYCLE; const H = col.beds[col.look[y]!]!.hard; return 1 + t * (0.35 / (H * H) - 1); } : undefined;
      sol = new Solver(net, { h: hh, U, K, run, kappa: kap, limit: lim, fix, bed, side: part, held }, sd + q, 0.6); sol.roof = 8200 * s.gscale; if (s.sea) sol.base = low + 0.1;
      for (let k = 0; k < it; k++) { if (dx * q < 100) sol.creep(dt); sol.route(); sol.gather(fl, lo); sol.erode(dt, q > 1 && k < 4 ? 1 : 0.5); 
        // Finer maps see small slopes the coarser one could not, and would stand higher everywhere. The broad height is the
        // coarser map's, so that neighbours meet and nothing rises as one comes near: uplift gives way until it is.
        { const df = new Float64Array(T); for (let c = 0; c < T; c++) df[c] = hh[c]! - go[c]!; const b = blur(df, w, Math.max(1, Math.round(7 / q))); for (let c = 0; c < T; c++) if (!fix[c]) { hh[c] = hh[c]! - 0.6 * b[c]!; if (s.sea && hh[c]! < low + 0.3) hh[c] = low + 0.3; } }
        if (k < it - 3) sol.salt = sd + q + 97 * k; }
      if (beside.length) for (let c = 0; c < T; c++) { if (fix[c]) continue; const m0 = (((c / w) | 0) * q + (q >> 1)) * n + (c % w) * q + (q >> 1), a = away[m0]!; if (a < 26 && near2[m0]) hh[c] = mix(hh[c]!, near2[m0]!, smooth(26, 0, a)); }      // both are ground of the same rivers here, so the mean of the two is too
      if (q === 1) sol.soften(L >= 12 ? 3 : 2, L >= 12 ? 40 : 12);      // frozen ground would else be all trenches one cell wide
      for (let k = 0; k < w; k++) for (const [c, i] of [[k, k + w], [(w - 1) * w + k, (w - 2) * w + k], [k * w, k * w + 1], [k * w + w - 1, k * w + w - 2]] as const) hh[c] = hh[i]!;
      last = hh; h = hh; W = w;
    }
    tick('erosion');
    const S = sol!, water = new Float32Array(N), ice = new Float32Array(N), fresh = new Float32Array(N), arm = new Float32Array(N), site: Site = { W: n, H: n, dx: metric(1, 0), dy: metric(0, 1), cell, seed: sd + 300, h, place: c => dir(c % n, (c / n) | 0), T0: c => { read(c % n, (c / n) | 0); return o.T - 273.15; }, water, ice, fresh, arm, lapse: s.lapse, gx: i * CORE, gy: j * CORE, away, past: new Float64Array(N), now: new Float64Array(N), icePast, iceNow };
    if (beside.length) for (let c = 0; c < N; c++) if (own[c]! >= 0) { const t = theirs(c), P = beside[own[c]!]!.m; h[c] = P.h[t]!; site.past[c] = P.past[t]!; site.now[c] = P.now[t]!; }
    if (s.sea) { S.base = 0.1; for (let c = 0; c < N; c++) if (h[c]! <= 0 && S.f.fix[c] !== 2) S.f.fix[c] = 1; }      // the sea is up
    const again = () => { S.route(); S.gather(inflow, load); };
    if (parent && L <= 9) { again(); glaciers(site, S, s.cooling); tick('ice'); again(); for (let c = 0; c < N; c++) if (h[c]! > 0 && S.fill[c]! > h[c]! + 40) h[c] = S.fill[c]! - 40; }
    else if (L > 9) { const even = blur(Float64Array.from(h), n, 4); for (let c = 0; c < N; c++) { const u = u0 + (c % n) * step, v = v0 + ((c / n) | 0) * step, q = this.hold(L - 3, f, u, v); let t = 0, g = 0; for (let k = 0; k < q.n; k++) { t += q.w[k]! * Math.max(0, spline(q.m[k]!.ice, SIDE, q.x[k]!, q.y[k]!)); g += q.w[k]! * spline(q.m[k]!.h, SIDE, q.x[k]!, q.y[k]!); } ice[c] = Math.max(0, Math.min(g + t, even[c]! + 2.2 * t) - h[c]!); } }      // thins to nothing where the coarser map's ice does, so there is no wall at its edge, and lies evenly over small gullies
    const over = new Float64Array(N).fill(-1e9); for (let c = 0; c < N; c++) if (ice[c]! > 1) over[c] = h[c]! + ice[c]!;
    if (parent) { again(); const past = -5.5 + s.cooling; for (let q = 0; q < 2; q++) { breach(site, S, c => { read(c % n, (c / n) | 0); return Math.max(smooth(past + 2, past, o.T - 273.15 - s.lapse * h[c]!), o.arid > 0.75 ? 1 : 0); }); again(); } rivers(site, S, L === 6 ? 300 : L === 9 ? 34 : 5, L === 6 ? 3000 : L === 9 ? 600 : 40); if (s.sea && L <= 9) deltas(site, S, 0.008, L === 6 ? 8e9 : 4e8, inflow); again(); lakes(site, S, c => { read(c % n, (c / n) | 0); return 1 - o.arid; }); for (let c = 0; c < N; c++) if (ice[c]! > 5) water[c] = 0; for (let c = 0; c < N; c++) if (over[c]! > h[c]!) ice[c] = over[c]! - h[c]!;      // channels dug under a glacier do not show on top of it
      if (L >= 12) { for (let c = 0; c < N; c++) if (beside.length && own[c]! >= 0) { const P = beside[own[c]!]!.m, t = theirs(c); fresh[c] = P.fresh[t]!; ice[c] = P.ice[t]!; } scree(site, S);
        // the last cells before a join ease onto the neighbour's finished ground, cones and ice and all
        for (let c = 0; c < N; c++) if (beside.length && own[c]! < 0 && lead[c]! >= 0 && away[c]! < 18 && inside(c, lead[c]!)) { const P = beside[lead[c]!]!.m, t = theirs(c, lead[c]!), w = smooth(18, 0, away[c]!); h[c] = mix(h[c]!, P.h[t]!, w); ice[c] = mix(ice[c]!, P.ice[t]!, w); fresh[c] = mix(fresh[c]!, P.fresh[t]!, w); } } }
    tick('rivers and mouths'); if (s.sea) shelf(site); tick('shelf');
    const out: Map2 = { level: L, f, i, j, dx, n, step, u0, v0, h: Float32Array.from(h), A: Float32Array.from(S.A), rec: S.rec, U: Float32Array.from(S.Q, (x, c) => x / S.A[c]!), water, arm, ice, fresh, past: Float32Array.from(site.past), now: Float32Array.from(site.now), seconds: 0 };
    if (beside.length) for (let c = 0; c < N; c++) if (own[c]! >= 0) { const t = theirs(c), P = beside[own[c]!]!.m, r = c + P.rec[t]! - t, x = c % n + P.rec[t]! % n - t % n; for (const k of ['h', 'A', 'U', 'water', 'arm', 'ice', 'fresh', 'past', 'now'] as const) out[k][c] = P[k][t]!; out.rec[c] = r >= 0 && r < N && x >= 0 && x < n ? r : c; }
    out.seconds = (performance.now() - t0) / 1000; this.log(`map ${L} ${f} ${i} ${j}: ${dx.toFixed(1)} m, ${out.seconds.toFixed(1)} s`); return out;
  }
}
const bilinear = (a: Float32Array, n: number, x: number, y: number) => { x = clamp(x, 0, n - 1.001); y = clamp(y, 0, n - 1.001); const i = x | 0, j = y | 0, p = x - i, q = y - j, o = j * n + i; return (a[o]! * (1 - p) + a[o + 1]! * p) * (1 - q) + (a[o + n]! * (1 - p) + a[o + n + 1]! * p) * q; };
/** Uniform cubic B-spline over cell centres: smooth, no overshoot. */
export function spline(a: Float32Array | Float64Array, n: number, x: number, y: number): number {
  x = clamp(x, 1, n - 2.001); y = clamp(y, 1, n - 2.001); const i = x | 0, j = y | 0, p = x - i, q = y - j, i0 = Math.min(i, n - 3), j0 = Math.min(j, n - 3);
  const w = (t: number, k: number) => k === 0 ? (1 - t) ** 3 / 6 : k === 1 ? (3 * t * t * t - 6 * t * t + 4) / 6 : k === 2 ? (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6 : t * t * t / 6;
  let s = 0; const a0 = w(p, 0), a1 = w(p, 1), a2 = w(p, 2), a3 = w(p, 3); for (let k = 0; k < 4; k++) { const o = (j0 + k - 1) * n + i0 - 1; s += w(q, k) * (a0 * a[o]! + a1 * a[o + 1]! + a2 * a[o + 2]! + a3 * a[o + 3]!); } return s;
}

/** The whole planet on a cube of six N x N faces with equal angles. */
export class Globe {
  s: Source; N: number; h!: Float32Array; A!: Float32Array; rec!: Int32Array; U!: Float32Array; ksn!: Float32Array; seconds = 0; dirs!: Float32Array;
  constructor(s: Source, N: number, log: (t: string) => void, store: Keep | null = null) {
    this.s = s; this.N = N; const make = () => { this.build(log); return [this.h, this.A, Float32Array.from(this.rec), this.U, this.ksn, this.dirs]; }, a = store ? store.once('globe' + N, make) : make();
    this.h = a[0]!; this.A = a[1]!; this.rec = Int32Array.from(a[2]!); this.U = a[3]!; this.ksn = a[4]!; this.dirs = a[5]!;
  }
  private build(log: (t: string) => void): void {
    const { s, N } = this, t0 = performance.now(), n = 6 * N * N, R = s.R;
    this.dirs = new Float32Array(n * 3); for (let c = 0; c < n; c++) { const d = this.dir(c); this.dirs.set(d, c * 3); }
    const D = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]], table = new Int32Array(n * 8), dist = new Float32Array(n * 8);
    for (let c = 0; c < n; c++) { const x = c % N, y = ((c / N) | 0) % N, f = (c / (N * N)) | 0; for (let k = 0; k < 8; k++) { const X = x + D[k]![0]!, Y = y + D[k]![1]!; let q: number; if (X >= 0 && Y >= 0 && X < N && Y < N) q = f * N * N + Y * N + X; else { q = this.cell(this.chart(f, X, Y)); if (q === c) q = -1; } table[c * 8 + k] = q; dist[c * 8 + k] = q < 0 ? 1 : Math.max(1, R * Math.hypot(this.dirs[c * 3]! - this.dirs[q * 3]!, this.dirs[c * 3 + 1]! - this.dirs[q * 3 + 1]!, this.dirs[c * 3 + 2]! - this.dirs[q * 3 + 2]!)); } }
    const net: Net = { n, off: new Int32Array(8), table, dist: new Float32Array(8), distAt: dist, W: N };
    const h = new Float64Array(n), U = new Float32Array(n), K = new Float32Array(n).fill(1), run = new Float32Array(n), limit = new Float32Array(n).fill(0.6), fix = new Uint8Array(n), o = BLANK(), base = new Float32Array(n);
    let sea = 0; for (let c = 0; c < n; c++) {
      const d: V3 = [this.dirs[c * 3]!, this.dirs[c * 3 + 1]!, this.dirs[c * 3 + 2]!]; s.at(d, o); const p: V3 = [d[0] * R, d[1] * R, d[2] * R], area = dist[c * 8]! * dist[c * 8 + 2]!;
      base[c] = o.base; h[c] = o.base + 60 * noise(p[0] / 9e4, p[1] / 9e4, p[2] / 9e4, s.seed + 80); U[c] = o.ksn * structure(p, o, s.seed, Math.sqrt(area)); run[c] = Math.max(o.run, 0.02) * area; if (s.sea && o.base <= LOW) { fix[c] = 1; h[c] = Math.min(o.base, LOW); sea++; } else if (s.sea && h[c]! < LOW + 1) h[c] = LOW + 1;
    }
    if (!sea) { let b = 0; for (let c = 1; c < n; c++) if (h[c]! < h[b]!) b = c; fix[b] = 1; }        // a dry world drains to its lowest basin
    const S = new Solver(net, { h, U, K, run, kappa: null, limit, fix }, s.seed, 0.4); S.roof = 8200 * s.gscale; if (s.sea) S.base = LOW + 0.1;
    for (let k = 0; k < 22; k++) { S.route(); S.gather(null, null); S.erode(k < 12 ? 5 : 2, k < 6 ? 1 : 0.5); }
    this.h = Float32Array.from(h); this.A = Float32Array.from(S.A); this.rec = S.rec; this.U = Float32Array.from(S.Q, (x, c) => x / S.A[c]!); this.ksn = U; this.seconds = (performance.now() - t0) / 1000; log(`globe 6 x ${N}^2: ${this.seconds.toFixed(1)} s`);
  }
  chart(f: number, x: number, y: number): V3 { const u = Math.tan(((x + 0.5) / this.N * 2 - 1) * Math.PI / 4), v = Math.tan(((y + 0.5) / this.N * 2 - 1) * Math.PI / 4), w = f & 1 ? -1 : 1; return unit(f < 2 ? [w, u, v] : f < 4 ? [v, w, u] : [u, v, w]); }
  dir(c: number): V3 { const N = this.N; return this.chart((c / (N * N)) | 0, c % N, ((c / N) | 0) % N); }
  gx = 0; gy = 0;
  private place(d: V3): number { const f = sector(d), w = Math.max(Math.abs(d[0]), Math.abs(d[1]), Math.abs(d[2])); this.gx = (Math.atan(su / w) * 4 / Math.PI + 1) / 2 * this.N - 0.5; this.gy = (Math.atan(sv / w) * 4 / Math.PI + 1) / 2 * this.N - 0.5; return f; }
  cell(d: V3): number { const f = this.place(d), N = this.N; return f * N * N + clamp(Math.round(this.gy), 0, N - 1) * N + clamp(Math.round(this.gx), 0, N - 1); }
  /** Smooth height. Cells past a face edge are fetched from the next face. */
  height(d: V3, a: Float32Array = this.h): number {
    const f = this.place(d), N = this.N, x = this.gx, y = this.gy, i = Math.floor(x), j = Math.floor(y), p = x - i, q = y - j, w = (t: number) => [(1 - t) ** 3 / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6, t * t * t / 6], wx = w(p), wy = w(q); let s = 0;
    for (let b = 0; b < 4; b++) for (let c = 0; c < 4; c++) { const X = i + c - 1, Y = j + b - 1, k = X >= 0 && Y >= 0 && X < N && Y < N ? f * N * N + Y * N + X : this.cell(this.chart(f, X, Y)); s += wx[c]! * wy[b]! * a[k]!; } return s;
  }
  feed(f: number, u0: number, v0: number, step: number, link: (cx: number, cy: number, rx: number, ry: number, zc: number, zr: number, A: number, Um: number, big: boolean) => void): void {
    const X = (c: number): [number, number] | null => { const x = this.dirs[c * 3]!, y = this.dirs[c * 3 + 1]!, z = this.dirs[c * 3 + 2]!, w = f < 2 ? x : f < 4 ? y : z; if ((f & 1 ? -w : w) < 0.2) return null; return [((f < 2 ? y : f < 4 ? z : x) - u0) / step, ((f < 2 ? z : f < 4 ? x : y) - v0) / step]; }, many = 40 * (this.s.R * 1.57 / this.N) ** 2 * 0.3;
    for (let c = 0; c < this.rec.length; c++) { const r = this.rec[c]!; if (r === c) continue; const p = X(c), q = X(r); if (p && q) link(p[0], p[1], q[0], q[1], this.h[c]!, this.h[r]!, this.A[c]!, this.U[c]!, this.A[c]! > many); }
  }
}
void prepare; void M; void dot; void hash4;

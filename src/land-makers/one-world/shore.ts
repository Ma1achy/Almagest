/**
 * The coast as one record (cloud/one-world-2, one-world/world/shore.ts): how far a place is from the water's edge, how deep the water, how much of the shore is sand. Sea, sand and foam all read it.
 * Bed: on sandy shores the beach of the surf's own law close in (planet-ocean/surf.ts, `bed`), then the depth of a shore at balance, A s^(2/3) (Dean 1977; A for coarse sand about 0.15, prior),
 * and the land part's sea floor from 1.5 to 6 km out. Rocky shores drop faster.
 * The old program measured the distance on squares of 2048 a side; here it is measured on tiles of the engine's cube, by the same rule: near the water a level measures for itself, farther off the
 * coarser one knows better. What a node gets does not depend on the page that asks, so neighbouring pages hold the same shore.
 */
import { noise, sat, smooth } from '../planet-surfaces/core.ts';
import { SPECTRA, sample } from '../planet-surfaces/materials.ts';

export interface Beach { slope: number; seed: number }
export interface Shore { beach: Beach; /** Sand of black basalt. */ black: boolean }
export const SHORE: Shore = { beach: { slope: 0.026, seed: 21 }, black: false };
/** Bed below still water at s m from the shore line; negative on land. A gentle bar, uneven along the shore. */
export function bed(b: Beach, s: number, y: number): number { const v = 9 * noise(y / 85, 0.3, 0.7, b.seed) + 4 * noise(y / 31, 1.3, 0.7, b.seed); s += v * (s > 0 ? 1 : 0.35); return s <= 0 ? s * b.slope * 1.3 : b.slope * (s - 22 * Math.exp(-(((s - 95) / 32) ** 2)) * (0.75 + 0.35 * noise(y / 120, 5, 5, b.seed))); }
/** The way along the shore for a swell that runs to `to`: crests cross a bending coast at changing angles. */
export const along = (x: number, y: number, to: readonly [number, number] = [0.866, 0.5]) => x * to[1] - y * to[0];

const INF = 1e12;
/** Exact squared distance to the nearest zero, in cells (Felzenszwalb and Huttenlocher). */
export function edt(f: Float32Array, n: number): Float32Array {
  const d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1), g = new Float64Array(n);
  const pass = (o: number, s: number) => {
    for (let q = 0; q < n; q++) g[q] = f[o + q * s]!;
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) { let s2 = 0; for (;;) { const p = v[k]!; s2 = (g[q]! + q * q - g[p]! - p * p) / (2 * q - 2 * p); if (s2 <= z[k]! && k > 0) k--; else break; } k++; v[k] = q; z[k] = s2; z[k + 1] = INF; }
    k = 0; for (let q = 0; q < n; q++) { while (z[k + 1]! < q) k++; d[q] = (q - v[k]!) ** 2 + g[v[k]!]!; }
    for (let q = 0; q < n; q++) f[o + q * s] = d[q]!;
  };
  for (let i = 0; i < n; i++) pass(i, n);
  for (let j = 0; j < n; j++) pass(j * n, 1);
  return f;
}

/** Widest texel that has a shore, m: the old program's. */
export const WIDEST = 260;
/** Nodes a side of a tile, and past it on each side; of the coarsest, whose measure must reach the whole way out. */
const SIDE = 64, PAST = 32, FAR = 54;
/** Texels up to which a level's own measure holds alone, and at which the coarser one has taken over. */
const OWN = 16, GONE = 22;
/** Half the width over which the land behind a shore is weighed, m, and in texels at most: finer levels read a coarser one. */
const BEHIND = 90, MOST = 16;
export interface Coast { /** Signed distance to the shore, m, positive at sea; no more than the coarsest level's reach, which is over 6.2 km, as far as a shore is asked for. */ sd: number; /** Mean height of the land within 90 m, and its share there (0: none). */ mean: number; land: number }
interface Tile { sd: Float32Array; sum: Float32Array | null; is: Float32Array | null }
/** Bare heights of nodes x0.. , y0.. of a face at a level, row by row. */
export type Heights = (face: number, level: number, x0: number, y0: number, nx: number, ny: number) => Float64Array;

export class Coasts {
  private tiles = new Map<string, Tile>();
  readonly top: number;
  /** `texel(level)`, m. */
  constructor(private heights: Heights, private texel: (level: number) => number, private keep = 600) { let l = 0; while (texel(l) > WIDEST) l++; this.top = l; }
  at(face: number, level: number, x: number, y: number, out: Coast): Coast {
    out.sd = this.read(face, level, x, y, 'sd');
    let l = level; while (l > this.top && BEHIND / this.texel(l) > MOST) l--;
    const k = 2 ** (level - l), is = this.read(face, l, x / k, y / k, 'is'); out.land = is;
    out.mean = is > 1e-6 ? this.read(face, l, x / k, y / k, 'sum') / is : 0;
    return out;
  }
  private node(face: number, level: number, x: number, y: number, what: keyof Tile): number { const i = Math.floor(x / SIDE), j = Math.floor(y / SIDE), a = this.tile(face, level, i, j)[what]; return a ? a[(y - j * SIDE) * SIDE + x - i * SIDE]! : 0; }
  private read(face: number, level: number, x: number, y: number, what: keyof Tile): number {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, n = (a: number, b: number) => this.node(face, level, a, b, what);
    if (!u && !v) return n(i, j);
    const p = u ? n(i, j) * (1 - u) + n(i + 1, j) * u : n(i, j); if (!v) return p;
    return p * (1 - v) + (u ? n(i, j + 1) * (1 - u) + n(i + 1, j + 1) * u : n(i, j + 1)) * v;
  }
  private tile(face: number, level: number, i: number, j: number): Tile {
    const key = `${face} ${level} ${i} ${j}`, had = this.tiles.get(key); if (had) return had;
    const t = this.make(face, level, i, j); if (this.tiles.size >= this.keep) this.tiles.clear(); this.tiles.set(key, t); return t;
  }
  private make(face: number, level: number, i: number, j: number): Tile {
    const T = this.texel(level), N2 = SIDE * SIDE, sd = new Float32Array(N2), first = level <= this.top, up = first ? null : new Float32Array(N2); let near = INF, one = 0;
    if (up) for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) { const c = up[y * SIDE + x] = this.read(face, level - 1, (i * SIDE + x) / 2, (j * SIDE + y) / 2, 'sd'); near = Math.min(near, Math.abs(c)); one |= c > 0 ? 1 : 2; }
    // Far from any water's edge nothing smaller can matter; nearer, an island or a pond that only this level has must be looked for.
    if (up && near > 200 * T) return { sd: up, sum: null, is: null };
    if (up && near > GONE * T && one !== 3) { const h = this.heights(face, level, i * SIDE, j * SIDE, SIDE, SIDE); if (h.every(v => v < 0 === (one === 1)) && BEHIND / T < 1) return { sd: up, sum: null, is: null }; }
    const past = first ? FAR : PAST, W = SIDE + 2 * past, h = this.heights(face, level, i * SIDE - past, j * SIDE - past, W, W), A = new Float32Array(W * W), B = new Float32Array(W * W); let wet = 0;
    for (let o = 0; o < W * W; o++) { const s = h[o]! < 0; if (s) wet++; A[o] = s ? 0 : INF; B[o] = s ? INF : 0; }
    const both = wet > 0 && wet < W * W; if (both) { edt(A, W); edt(B, W); }
    const reach = first ? FAR - 2 : PAST - 2;
    for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
      const o = (y + past) * W + x + past, k = y * SIDE + x, side = h[o]! < 0 ? 1 : -1, d = both ? Math.sqrt(side > 0 ? B[o]! : A[o]!) : INF, own = side * Math.min(d, reach) * T;
      if (!up) { sd[k] = own; continue; }
      const far = smooth(OWN * T, GONE * T, Math.abs(own)); sd[k] = own + (up[k]! - own) * far;
    }
    const R = Math.round(BEHIND / T); if (R > MOST) return { sd, sum: null, is: null };
    const r = Math.max(1, R), land = new Float32Array(W * W), is = new Float32Array(W * W); for (let o = 0; o < W * W; o++) if (h[o]! > 0) { is[o] = 1; land[o] = Math.min(h[o]!, 200); }
    return { sd, sum: box(land, W, r, past), is: box(is, W, r, past) };
  }
}
/** Mean over 2r + 1 nodes each way, for the inner nodes. */
function box(a: Float32Array, W: number, r: number, past: number): Float32Array {
  const c = new Float32Array(W * SIDE), out = new Float32Array(SIDE * SIDE), k = 1 / (2 * r + 1);
  for (let y = 0; y < W; y++) { let s = 0; for (let x = past - r; x <= past + r; x++) s += a[y * W + x]!; for (let x = 0; x < SIDE; x++) { c[y * SIDE + x] = s * k; s += a[y * W + x + past + r + 1]! - a[y * W + x + past - r]!; } }
  for (let x = 0; x < SIDE; x++) { let s = 0; for (let y = past - r; y <= past + r; y++) s += c[y * SIDE + x]!; for (let y = 0; y < SIDE; y++) { out[y * SIDE + x] = s * k; s += c[(y + past + r + 1) * SIDE + x]! - c[(y + past - r) * SIDE + x]!; } }
  return out;
}

export interface Ground { h: number; rough: number; wood: number }
export interface ShorePaints { sand: Float64Array; rock: Float64Array }
export const shorePaints = (q: Shore, um: readonly number[]): ShorePaints => ({
  sand: Float64Array.from(um, l => { const v = sample(q.black ? SPECTRA.basalt : SPECTRA.sand, l); return q.black ? v : 0.45 * v + 0.55 * (0.36 + 0.3 * (l - 0.4)); }),
  rock: Float64Array.from(um, l => 0.55 * sample(SPECTRA.shale, l)) });
/** Changes one place: x, y m east and north of the site, T its texel, `river` its share of fresh water. Gives how sandy the shore is, 0 away from it. */
export function shore(q: Shore, paint: ShorePaints, c: Coast, x: number, y: number, T: number, river: number, g: Ground, alb: Float64Array): number {
  const s = c.sd, b = q.beach, { sand, rock } = paint, n = alb.length; if (T > WIDEST || s < -130 - T || s > 6200) return 0;
  const wob = 5 * noise(x / 300, y / 300, 0.3, 501), be = c.land > 1e-6 ? smooth(17, 7, c.mean + wob) : 0.9, l = along(x, y);
  if (s > 0) {
    const dean = 0.15 * s ** (2 / 3) * (1 + 2.2 * (1 - be)), near = bed(b, s, l), deep = Math.max(-g.h, 12), rocky = Math.min(0.12 * s + 0.6 * Math.abs(noise(x / 9, y / 9, 0.2, 77)) * smooth(60, 5, s), dean * 1.6);
    const d0 = near + (dean - near) * smooth(120, 420, s), d1 = rocky + (dean * 1.6 - rocky) * smooth(80, 500, s), d = Math.max(d1 + (d0 - d1) * be, 0.02);
    g.h = -(d + (deep - d) * smooth(1500, 6000, s)); for (let k = 0; k < n; k++) alb[k] = sat(sand[k]! * be + rock[k]! * (1 - be)); return be;
  }
  // The beach: from the water's edge up to a low rise, narrower and broken toward rock.
  const wide = 34 * (0.9 + 0.3 * noise(x / 210, y / 210, 0.7, 502)), sh = Math.min(1, 1.2 * wide / T), on = be * smooth(-wide * 1.35, -wide * 0.8, s) * (1 - river) * (T > wide ? sh : 1), lift = -bed(b, Math.min(s, 0), l), dune = 1.1 * smooth(-wide * 0.6, -wide * 1.1, s) * (0.5 + 0.5 * noise(x / 13, y / 13, 0.3, 503));
  if (on > 0.003) {
    const flat = Math.min(g.h, lift + dune * 0.6 + 0.02); g.h = Math.max(g.h + (Math.max(flat, 0.02 + 0.026 * -s) - g.h) * on, 0.02);
    for (let k = 0; k < n; k++) alb[k] = sat(alb[k]! + (sand[k]! * (1 + 0.06 * noise(x / 3, y / 3, 0.1, 504)) - alb[k]!) * on);
    g.wood *= 1 - on; g.rough *= (1 - 0.7 * on) ** 2;
  } else if (be < 0.5 && s > -14) { const f = smooth(-14, -5, s) * (1 - be) * Math.min(1, 14 / T); for (let k = 0; k < n; k++) alb[k] = sat(alb[k]! + (rock[k]! - alb[k]!) * f * 0.85); }
  return 0;
}

/**
 * The old ground close by on all of a world: slabs, ripples, gravel and bowls of cloud/ground-close, by its own maker (src/makers/ground/core), laid on the world's own hills. Which maker follows from
 * the world's record (engine/worlds/system/index.ts). The maker's ground is flat and never ends; a world is cut into blocks some two kilometres wide, each with a piece of it of its own, turned its own way,
 * and two blocks go over into each other within some metres.
 */
import { inFrame, standing } from '../../../../engine/level/stand';
import { GROUND, type Wide } from '../../../../makers/ground/core';
import { broadAt, fullAt } from '../../../../makers/ground/makers';
import type { V3 } from '../../../../core/light/sunlight';
import { direction, faceOf, texelM } from '../../../../core/math/cube';
import { hash4, smooth } from '../../../../makers/land/noise';

export type Strewn = 'mars' | 'moon';
export const wideOf = (s: Strewn): Wide => `wide ${s}`;
/** Width of a block about, m; how far from its own origin a block takes its piece; half the way from one block into the next. */
const BLOCK_M = 2000, FAR_M = 8000, SEAM_M = 12;
/** Under texels wider than this nothing of it shows, m; its colours come in from `COLOUR_M[0]` to `[1]`. */
export const WIDEST_STREWN_M = 60, COLOUR_M = [30, 6] as const;
export const blockLevel = (radiusM: number): number => Math.max(0, Math.round(Math.log2(Math.PI / 2 * radiusM / BLOCK_M)));

/** One block's piece: its middle on the world, the maker's axes there, and the maker's coordinates of that middle, m. */
export interface Block { mid: V3; x: V3; y: V3; at: [number, number]; heading: number; radiusM: number }
const blocks = new Map<string, Block>(), MOST = 400;
export function blockOf(radiusM: number, seed: number, face: number, i: number, j: number): Block {
  const k = `${radiusM},${seed},${face},${i},${j}`, had = blocks.get(k);
  if (had) return had;
  const n = 2 ** blockLevel(radiusM), mid = direction(face, 2 * (i + 0.5) / n - 1, 2 * (j + 0.5) / n - 1), u = (q: number) => hash4(i, j, 8 * face + q, seed) / 4294967296, heading = 2 * Math.PI * u(1);
  const b: Block = { mid, ...axesAt(mid, heading), at: [2 * FAR_M * (u(2) - 0.5), 2 * FAR_M * (u(3) - 0.5)], heading, radiusM };
  if (blocks.size >= MOST) blocks.clear();
  blocks.set(k, b);
  return b;
}
/** The maker's coordinates of a direction. */
export const onBlock = (b: Block, d: ArrayLike<number>): [number, number] => [b.at[0] + (d[0]! * b.x[0] + d[1]! * b.x[1] + d[2]! * b.x[2]) * b.radiusM, b.at[1] + (d[0]! * b.y[0] + d[1]! * b.y[1] + d[2]! * b.y[2]) * b.radiusM];

/** Which blocks a direction lies in, and how much in each; more than one only within a seam. At the edges of the cube there is no seam. */
function sharesAt(radiusM: number, seed: number, d: V3, out: (b: Block, key: number, share: number) => void): void {
  const n = 2 ** blockLevel(radiusM), a = faceOf(d), X = (a.u + 1) / 2 * n, Y = (a.v + 1) / 2 * n, i = Math.min(n - 1, Math.floor(X)), j = Math.min(n - 1, Math.floor(Y)), l = 1 / (1 + a.u * a.u + a.v * a.v), wide = 2 * radiusM / n * Math.sqrt(l);
  const over = (f: number, k: number): [number, number] => { const m = Math.min(f, 1 - f) * wide, to = k + (f < 0.5 ? -1 : 1); return m >= SEAM_M || to < 0 || to >= n ? [k, 0] : [to, 0.5 * smooth(SEAM_M, 0, m)]; };
  const [ti, p] = over(X - i, i), [tj, q] = over(Y - j, j), one = (x: number, y: number, s: number) => { if (s > 0) out(blockOf(radiusM, seed, a.face, x, y), (a.face * n + y) * n + x, s); };
  one(i, j, (1 - p) * (1 - q)); one(ti, j, p * (1 - q)); one(i, tj, (1 - p) * q); one(ti, tj, p * q);
}
/** Points sorted by the block that answers for them. */
function gathered(radiusM: number, seed: number, n: number, at: (i: number) => V3) {
  const by = new Map<number, { points: number[]; which: number[]; share: number[] }>();
  for (let i = 0; i < n; i++) { const d = at(i); sharesAt(radiusM, seed, d, (b, key, s) => { let g = by.get(key); if (!g) by.set(key, g = { points: [], which: [], share: [] }); g.points.push(...onBlock(b, d)); g.which.push(i); g.share.push(s); }); }
  return by.values();
}
/** Adds the maker's broad lie, bowls and swells of tens of metres, to the heights `h`. */
export function strew(s: Strewn, seed: number, radiusM: number, n: number, at: (i: number) => V3, h: Float64Array): void {
  for (const g of gathered(radiusM, seed, n, at)) { const z = broadAt(wideOf(s), g.points); g.which.forEach((i, k) => { h[i] = h[i]! + g.share[k]! * z[k]!; }); }
}
/** What its full ground has over the broad lie, m, its three colours, and how much they count at texels so wide. */
export function strewnPaint(s: Strewn, seed: number, radiusM: number, texel: number, n: number, at: (i: number) => V3): { more: Float32Array; sent: Float32Array; way: Uint8Array; colour: number } {
  const out = { more: new Float32Array(n), sent: new Float32Array(3 * n), way: new Uint8Array(n), colour: smooth(COLOUR_M[0], COLOUR_M[1], texel) }, best = new Float32Array(n);
  for (const g of gathered(radiusM, seed, n, at)) {
    const f = fullAt(wideOf(s), g.points, texel), z = broadAt(wideOf(s), g.points);
    g.which.forEach((i, k) => { const o = GROUND * k, w = g.share[k]!; out.more[i]! += w * (f[o]! - z[k]!); for (let c = 0; c < 3; c++) out.sent[3 * i + c]! += w * f[o + 1 + c]!; if (w > best[i]!) { best[i] = w; out.way[i] = f[o + 5]!; } });
  }
  return out;
}
export const showsStrewn = (radiusM: number, level: number): boolean => texelM(radiusM, level) < WIDEST_STREWN_M;
/** Axes on the ground, turned by `heading`: as engine/level/stand.ts `standing` has them. */
function axesAt(mid: V3, heading: number): { x: V3; y: V3 } { const q = standing(mid, heading); return { x: [...inFrame(q, [1, 0, 0])] as V3, y: [...inFrame(q, [0, 1, 0])] as V3 }; }

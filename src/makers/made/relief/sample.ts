// @ts-nocheck
// The old makers' own text (cloud/buildings 18d744f11, photoreal/tools/objects/planet-land/sample.ts): only where it imports from is changed, and what it asked of files. Do not edit; ask it from outside.
// Reading the land maps at any place and texel size.
import { type V3, clamp, sector, smooth, su, sv } from '../planet-surfaces/core.ts';
import { APRON, CORE, LEVELS, type Land, type Map2, SIDE, bend, hidden, spline } from './surface.ts';

export interface Ground { h: number; A: number; water: number; arm: number; ice: number; fresh: number; /** the same as A, spread over some cells: wet ground beside the stream */ Aw: number; /** slope over some 100 m or eight cells: what a hillside is, not a bank */ broad: number; dx: number; slope: number; g: V3 }
const PL = ['h', 'A', 'water', 'arm', 'ice', 'fresh'] as const;
interface Mip { n: number; q: number; p: Float32Array[] }
const mips = new WeakMap<Map2, Mip[]>();
function mip(m: Map2, k: number): Mip {
  let a = mips.get(m); if (!a) { const A = m.A.map(x => Math.log2(Math.max(x, 1))); a = [{ n: SIDE, q: 1, p: [m.h, A, m.water, m.arm, m.ice, m.fresh] }]; mips.set(m, a); }
  while (a.length <= k) { const b = a[a.length - 1]!, n = b.n >> 1; a.push({ n, q: b.q * 2, p: b.p.map((s, z) => { const t = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = 2 * y * b.n + 2 * x; t[y * n + x] = z === 1 ? Math.max(s[o]!, s[o + 1]!, s[o + b.n]!, s[o + b.n + 1]!) : (s[o]! + s[o + 1]! + s[o + b.n]! + s[o + b.n + 1]!) / 4; } return t; }) }); }
  return a[k]!;
}
const bil = (a: Float32Array, n: number, x: number, y: number) => { x = clamp(x, 0, n - 1.001); y = clamp(y, 0, n - 1.001); const i = x | 0, j = y | 0, p = x - i, q = y - j, o = j * n + i; return (a[o]! * (1 - p) + a[o + 1]! * p) * (1 - q) + (a[o + n]! * (1 - p) + a[o + n + 1]! * p) * q; };
/** Level of map a page texel reads: the finest whose cells are no more than half as fine as needed. */
export const levelOf = (R: number, texel: number) => { const l = Math.log2(2 * R / (CORE * texel)); for (const L of LEVELS) if (l < L - 1.8) return L === LEVELS[0] ? 0 : L - 3; return LEVELS[LEVELS.length - 1]!; };
export function ground(land: Land, d: V3, texel: number, o: Ground): Ground {
  const R = land.s.R, L = levelOf(R, texel); o.h = o.A = o.water = o.arm = o.ice = o.fresh = o.Aw = o.broad = 0; o.g = [0, 0, 0];
  const U = L < 12 ? land.inputs(d).ksn : 0;
  if (L === 0) { o.h = land.globe.height(d); if (o.h > 0) o.h += hidden(U, R * 1.57 / land.globe.N, 0) * smooth(0, 60, o.h); o.A = 0; o.dx = R * 1.57 / land.globe.N; o.water = o.h <= 0 ? 0 : 0; o.arm = 1; return o; }
  const f = sector(d), U0 = su, V0 = sv, s = 2 ** L * CORE / 2, last = LEVELS[LEVELS.length - 1]!, cell = R / s, q0: V3 = [d[0] * R, d[1] * R, d[2] * R], u = U0 + (L < last ? bend(q0, 0, cell, land.s.seed) / R : 0), v = V0 + (L < last ? bend(q0, 1, cell, land.s.seed) / R : 0), k = Math.max(0, Math.min(3, Math.round(Math.log2(texel * s / R))));
  const H = land.hold(L, f, u, v), edge = H.edge; let du = 0, dv = 0;
  for (let c = 0; c < H.n; c++) {
    const m = H.m[c]!, M = mip(m, k), w = H.w[c]!, px = (H.x[c]! + 0.5) / M.q - 0.5, py = (H.y[c]! + 0.5) / M.q - 0.5, z = m.step * M.q * 2; o.dx = m.dx;
    o.h += w * rd(M, k, m, px, py); o.A += w * bil(M.p[1]!, M.n, px, py); o.water += w * bil(M.p[2]!, M.n, px, py); o.arm += w * bil(M.p[3]!, M.n, px, py); o.ice += w * bil(M.p[4]!, M.n, px, py); { const Q = mip(m, k + 1); o.fresh += w * bil(Q.p[5]!, Q.n, (H.x[c]! + 0.5) / Q.q - 0.5, (H.y[c]! + 0.5) / Q.q - 0.5); }
    { const Q = mip(m, k + 2), qx = (H.x[c]! + 0.5) / Q.q - 0.5, qy = (H.y[c]! + 0.5) / Q.q - 0.5; o.Aw += w * bil(Q.p[1]!, Q.n, qx, qy); const B = mip(m, k + 3), bx = (H.x[c]! + 0.5) / B.q - 0.5, by = (H.y[c]! + 0.5) / B.q - 0.5, e = 2 * m.dx * B.q; o.broad += w * Math.hypot(bil(B.p[0]!, B.n, bx + 1, by) - bil(B.p[0]!, B.n, bx - 1, by), bil(B.p[0]!, B.n, bx, by + 1) - bil(B.p[0]!, B.n, bx, by - 1)) / e; }
    du += w * (rd(M, k, m, px + 1, py) - rd(M, k, m, px - 1, py)) / z; dv += w * (rd(M, k, m, px, py + 1) - rd(M, k, m, px, py - 1)) / z;
  }
  if (edge < 1) o.h = edge * o.h + (1 - edge) * land.field(L - 3, f, u, v);
  if (L < 12 && o.h > 0) o.h += hidden(U, o.dx, L) * smooth(0, 60, o.h) * (1 - Math.min(1, o.water));
  o.h += o.ice;
  // slope as a vector
  const iu = f < 2 ? 1 : f < 4 ? 2 : 0, iv = f < 2 ? 2 : f < 4 ? 0 : 1, c = du * d[iu]! + dv * d[iv]!;
  o.g = [-c * d[0], -c * d[1], -c * d[2]]; o.g[iu]! += du; o.g[iv]! += dv; o.g[0] /= R; o.g[1] /= R; o.g[2] /= R;
  return o;
}
const rd = (M: Mip, k: number, m: Map2, x: number, y: number) => k ? bil(M.p[0]!, M.n, x, y) : spline(m.h, SIDE, x, y);
void PL;
export const CELLS = CORE;

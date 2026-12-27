// @ts-nocheck
// The old makers' own text (cloud/buildings 18d744f11, photoreal/tools/objects/living-ground/levels.ts): only where it imports from is changed, and what it asked of files. Do not edit; ask it from outside.
import GAINS from './gains.json';
// The far level of a tree: a small box of cells holding how much of the light its leaves and wood stop, made from the very same skeleton and shoots.
// A cell with leaves in bunches stops less than the same leaves spread evenly; the finer cells inside say how much less.
import { type V3, type Volume, at, sat } from './kit.ts';
import { type Kit, type Tree } from './plants/tree.ts';
import { leafArea } from '../../flora/growth/grow';
import { fill } from '../../flora/growth/leaf';
import { existsSync, readFileSync } from '../node.ts';

/** Measured by calibrate.py for each kind: how much body and how much light the cells need to look like the whole tree. First pair 64 cells, second 20. */
const G0: Record<string, [number, number, number, number]> = GAINS as never, MID = ((v: number[][]) => v.length ? [0, 1, 2, 3].map(i => v.reduce((a, b) => a + b[i]!, 0) / v.length) : [1, 1, 1, 1])(Object.values(G0));
/** n: cells along the longest side. */
export function volume(k: Kit, T: Tree, n = 20, bare = 0): Volume {
  const Q = n > 40 ? 2 : 3, K = T.K, S = k.S, lo: V3 = [1e9, 1e9, 0], hi: V3 = [-1e9, -1e9, 0], pad = S.shoot.len * 0.7; for (let i = 0; i < K.n; i++) { const p = K.P[i]!; for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a]!, p[a]! - pad); hi[a] = Math.max(hi[a]!, p[a]! + pad); } } if (S.form === 'palm') { const p = K.P[K.n - 1]!; for (let a = 0; a < 2; a++) { lo[a] = Math.min(lo[a]!, p[a]! - 4); hi[a] = Math.max(hi[a]!, p[a]! + 4); } hi[2] += 2.5; } lo[2] = 0;
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2]) / n, N = [0, 1, 2].map(a => Math.max(2, Math.ceil((hi[a]! - lo[a]!) / size))) as V3, W = N.map(x => x * Q) as V3, F = new Float64Array(W[0] * W[1] * W[2]), D = new Float64Array(F.length), h = size / Q, cell = N[0] * N[1] * N[2], dens = new Float32Array(cell), col = new Uint8Array(4 * cell), G: V3 = [lo[0], lo[1], 0];
  const drop = (A: Float64Array, p: V3, a: number) => { const x = Math.floor((p[0] - G[0]) / h), y = Math.floor((p[1] - G[1]) / h), z = Math.floor(p[2] / h); if (x < 0 || y < 0 || z < 0 || x >= W[0] || y >= W[1] || z >= W[2]) return; A[(z * W[1] + y) * W[0] + x]! += a; };
  // leaves: each shoot's own leaves at a few of their places
  const live = k.shoots.length > 0, filled = S.leaf.shape === 'needle' || S.leaf.shape === 'feather' || S.leaf.shape === 'fan' ? 0 : fill(S.leaf); if (live && !(bare >= 0.99)) for (const a of K.at) { const s = k.shoots[a.kind % k.shoots.length]!, sc = Math.hypot(a.m[0]!, a.m[4]!, a.m[8]!), f = S.leaf.shape === 'needle' ? 0.62 : S.leaf.shape === 'feather' ? 0.4 : S.leaf.shape === 'fan' ? 0.62 : filled, one = S.leaf.L * S.leaf.W * f * sc * sc * (1 - bare), m = Math.min(n > 40 ? 24 : 9, s.leaves.length); for (let i = 0; i < m; i++) { const l = s.leaves[Math.floor((i + 0.5) / m * s.leaves.length)]!, p = at(a.m, [l.m[3]! + l.m[2]! * S.leaf.L * 0.5, l.m[7]! + l.m[6]! * S.leaf.L * 0.5, l.m[11]! + l.m[10]! * S.leaf.L * 0.5]); drop(F, p, 0.5 * one * l.k * l.k * s.leaves.length / m); } }
  if (S.form === 'palm') for (const a of K.at) for (let i = 1; i < 24; i++) { const v = i / 24, c = 1.15 * v; for (const y of [-0.3, 0.3]) drop(F, at(a.m, [-4.4 * (1 - Math.cos(c)) / 1.15, y * Math.sin(Math.PI * v), 4.4 * Math.sin(c) / 1.15]), 0.5 * 4.4 * 0.9 * 0.5 / 46); }
  if (S.form === 'fork') for (const a of K.at) if (a.kind === 0) for (let i = 0; i < 6; i++) drop(F, at(a.m, [0.14 * Math.cos(i), 0.14 * Math.sin(i), 0.05 + 0.05 * i]), 0.03);
  for (let i = 1; i < K.n; i++) { const u = K.up[i]!; if (u < 0 || K.r[i]! < 0) continue; const p = K.P[i]!, q = K.P[u]!, L = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), r = K.r[i]!, m = Math.max(1, Math.ceil(L / h)), w = Math.max(1, Math.ceil(2 * r / h)); for (let j = 0; j < m; j++) for (let x = 0; x < w; x++) for (let y = 0; y < w; y++) { const t = (j + 0.5) / m, ox = w > 1 ? ((x + 0.5) / w * 2 - 1) * r : 0, oy = w > 1 ? ((y + 0.5) / w * 2 - 1) * r : 0; if (ox * ox + oy * oy > r * r) continue; drop(D, [q[0] + (p[0] - q[0]) * t + ox, q[1] + (p[1] - q[1]) * t + oy, q[2] + (p[2] - q[2]) * t], w > 1 ? 3 * h * h : 1.57 * r * L / m); } }
  const gn = G0[S.name] ?? MID, vol = h * h * h, col0 = k.S.form === 'column' ? 0 : 1; void col0;
  for (let z = 0; z < N[2]; z++) for (let y = 0; y < N[1]; y++) for (let x = 0; x < N[0]; x++) {
    const o = (z * N[1] + y) * N[0] + x; let lf = 0, wd = 0, s = 0; const g = (a: number, b: number, c: number) => { const i = ((z * Q + c) * W[1] + y * Q + b) * W[0] + x * Q + a; return (F[i]! + D[i]!) / vol * h; };
    for (let c = 0; c < Q; c++) for (let b = 0; b < Q; b++) for (let a = 0; a < Q; a++) { const i = ((z * Q + c) * W[1] + y * Q + b) * W[0] + x * Q + a; lf += F[i]!; wd += D[i]!; } if (lf + wd <= 0) continue;
    for (let ax = 0; ax < 3; ax++) { let T0 = 0; for (let i = 0; i < Q; i++) for (let j = 0; j < Q; j++) { let t = 0; for (let l = 0; l < Q; l++) t += ax === 0 ? g(l, i, j) : ax === 1 ? g(i, l, j) : g(i, j, l); T0 += Math.exp(-t) / (Q * Q); } s += -Math.log(Math.max(T0, 1e-6)) / size / 3; }
    // the last factors are measured against the whole tree: measure.py
    dens[o] = s * (n > 40 ? 0.92 * gn[0]! : 0.78 * gn[2]!); /* leaves at the top stand in full light, those below in each other's shade: a lone tree keeps its mean, and a closed wood seen from above, which shows its tops only, comes out as bright as its trees */ const top = sat(z / N[2]), lit = Math.max(0.5, (S.leaf.shape === 'needle' ? 0.72 + 0.34 * top : 0.64 + 0.84 * top) * (n > 40 ? 0.92 * gn[1]! : 0.78 * gn[3]!)) /* never black: light comes up from the ground too */; col[4 * o] = col[4 * o + 1] = col[4 * o + 2] = 128 * lit; col[4 * o + 3] = Math.min(255, 255 * wd / (lf + wd));
  }
  return { n: N, lo, hi: [lo[0] + N[0] * size, lo[1] + N[1] * size, N[2] * size], dens, col, leaf: k.leaf, wood: k.plain };
}
export { leafArea };

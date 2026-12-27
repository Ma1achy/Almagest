/**
 * Gas lit from inside (cloud/early-universe scenes.py, glow_view.py block): the first star, the first stars near by, the first galaxy in the bubble it has cleared, a quasar's halo. A block of the web's own
 * gas at that moment, or an even one where the star has long blown it, and how far the light has gone in it. The places are the old pictures' (first-gas-view.ts).
 */
import { H, OB, growth } from '../../../universe/time/cosmology';
import { above, pack, parentBox, region, spacing } from '../../../universe/address/field';
import { clear } from '../../../universe/kernels';
import type { Vec3 } from '../../../universe/interface';
import { FRONT, blurred, fronts, type Site } from '../core';
import { LIT, cellsOf, type Lit, type LitName } from './view';

/** Matter (mean 1) on n^3 cells of a box about a place, both comoving. */
export function gasBlock(seed: number, centre: Readonly<Vec3>, across: number, level: number, z: number, n: number, sub = 2): Float32Array<ArrayBuffer> {
  const h = spacing(level), D = growth(z), at = (lo: Vec3, m: number) => { const p = parentBox(lo, m), r = region(seed, level, lo, m, above(seed, level - 1, p.lo, p.n), false), f = pack(r.total, lo, m, lo, m); clear(); return f; };
  // the bulk motion is followed, so that the right matter fills the box
  const near = at(centre.map(c => Math.floor(c / h) - 2) as Vec3, 5), shift = [1, 2, 3].map(a => near.data[a]!.reduce((s, v) => s + v, 0) / near.data[a]!.length * near.scale[a]! * D);
  const m = Math.ceil(1.7 * across / h) + 4, lo = centre.map((c, a) => Math.floor((c - shift[a]!) / h) - (m >> 1)) as Vec3, f = at(lo, m);
  // each point stands for `sub` each way: six-point interpolation between
  const between = (f: number) => [-2, -1, 0, 1, 2, 3].map((a, _, all) => all.reduce((w, b) => b === a ? w : w * (f - b) / (a - b), 1));
  const fine = sub * (m - 6), nodes = Array.from({ length: fine }, (_, i) => ({ c: 3 + Math.floor(i / sub), w: i % sub ? between(i % sub / sub) : null })), k = n / across, grid = new Float32Array(n ** 3), weight = (h / sub * k) ** 3;
  const line = [0, 1, 2].map(() => new Float64Array(m)), plane = [0, 1, 2].map(() => new Float64Array(fine * m));
  for (let x = 0; x < fine; x++) {
    const X = nodes[x]!, from = X.w ? X.c - 2 : X.c, wx = X.w ?? [1];
    for (let a = 0; a < 3; a++) {
      const d = f.data[a + 1]!, s = f.scale[a + 1]! * D, half = new Float64Array(m * m), P = plane[a]!;
      wx.forEach((w, q) => { const o = (from + q) * m * m; for (let i = 0; i < m * m; i++) half[i]! += w * d[o + i]! * s; });
      for (let y = 0; y < fine; y++) { const Y = nodes[y]!, L = line[a]!.fill(0); (Y.w ?? [1]).forEach((w, q) => { const o = ((Y.w ? Y.c - 2 : Y.c) + q) * m; for (let i = 0; i < m; i++) L[i]! += w * half[o + i]!; }); P.set(L, y * m); }
    }
    for (let y = 0; y < fine; y++) for (let w = 0; w < fine; w++) {
      const W = nodes[w]!, p = [0, 0, 0];
      for (let a = 0; a < 3; a++) { const P = plane[a]!, o = y * m + (W.w ? W.c - 2 : W.c); if (W.w) for (let q = 0; q < 6; q++) p[a]! += W.w[q]! * P[o + q]!; else p[a] = P[o]!; }
      const g = [x, y, w].map((i, a) => (((lo[a]! + 3) * sub + i) * h / sub + p[a]! - centre[a]! + across / 2) * k - .5), i = Math.floor(g[0]!), j = Math.floor(g[1]!), l = Math.floor(g[2]!);
      if (i < 0 || j < 0 || l < 0 || i >= n - 1 || j >= n - 1 || l >= n - 1) continue;
      const u = g[0]! - i, v = g[1]! - j, s = g[2]! - l, o = (i * n + j) * n + l;
      for (let q = 0; q < 8; q++) grid[o + (q & 1 ? n * n : 0) + (q & 2 ? n : 0) + (q >> 2)]! += weight * (q & 1 ? u : 1 - u) * (q & 2 ? v : 1 - v) * (q >> 2 ? s : 1 - s);
    }
  }
  return blurred(grid, n);
}
/** Hydrogen atoms a cm^3 today (cosmology.py NH0). */
export const NH0 = 1.123e-5 * OB * H * H * (1 - .245);
const KPC = 3.0857e21, NONE = [0, 0, 0, 0, 0] as const;
export function siteOf(l: Lit): Site {
  const s = l.source, b = l.block; return { at: [.5, .5, .5], core: s.core ?? NONE, threads: s.threads, seed: s.seed, n0: s.atoms ?? NH0 * (1 + l.z) ** 3, across: ('kpc' in b ? b.kpc : b.across / (1 + l.z) * 1e3) * KPC, photons: s.photons, seconds: s.years * 3.156e7, clump: s.clump, axis: s.axis ?? [0, 0, 1], cosine: s.cosine ?? 1 };
}
/** scipy's gaussian_filter on the light's reach: rows end at the poles, a row goes round. */
function softened(v: Float32Array, [down, along]: readonly [number, number]): Float32Array<ArrayBuffer> {
  const { a, b } = FRONT, bell = (s: number) => { const r = Math.trunc(4 * s + .5), w = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-.5 * ((i - r) / s) ** 2)), all = w.reduce((x, y) => x + y, 0); return w.map(x => x / all); }, W = bell(down), R = bell(along), t = new Float64Array(a * b), out = new Float32Array(a * b);
  for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) W.forEach((w, q) => { t[i * b + j]! += w * v[Math.min(a - 1, Math.max(0, i + q - (W.length >> 1))) * b + j]!; });
  for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) { let s = 0; R.forEach((w, q) => { s += w * t[i * b + (((j + q - (R.length >> 1)) % b) + b) % b]!; }); out[i * b + j] = s; }
  return out;
}
/** What the picture needs: the gas, and the light's reach in each direction. */
export function litGas(seed: number, name: LitName): { gas: Float32Array<ArrayBuffer>; front: Float32Array<ArrayBuffer> } {
  const l: Lit = LIT[name], b = l.block, s = l.source, cells = cellsOf(l), gas = 'even' in b ? new Float32Array(cells ** 3).fill(b.even) : gasBlock(seed, b.centre, b.across, b.level, l.z, cells, b.sub);
  let front = Float32Array.from(fronts(siteOf(l), gas, cells, 0, FRONT.a)); if (s.widen) front = front.map(r => Math.max(r, s.widen!)); if (s.soften) front = softened(front, s.soften);
  return { gas: 'thin' in b && b.thin ? gas.map(v => b.thin![0] * Math.min(v, b.thin![1])) : gas, front };
}

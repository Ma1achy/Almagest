/**
 * A first galaxy in the bubble that its light has cleared (cloud/early-universe scenes.py _bubble, glow_view.py block): a block of the web's own gas at redshift 11, and how far the light has gone in it.
 * The place is the old picture's: the heaviest halo of its search, whose galaxies made 3.29e53 photons a second.
 */
import { H, OB, growth } from '../universe/cosmology';
import { above, pack, parentBox, region, spacing } from '../universe/field';
import { clear } from '../universe/kernels';
import type { Vec3 } from '../universe/interface';
import { FRONT, blurred, fronts, type Site } from './core';
import { BUBBLE, CELLS } from './first-gas-view';

/** Matter (mean 1) on n^3 cells of a box about a place, both comoving. */
export function gasBlock(seed: number, centre: Readonly<Vec3>, across: number, level: number, z: number, n: number): Float32Array<ArrayBuffer> {
  const h = spacing(level), D = growth(z), at = (lo: Vec3, m: number) => { const p = parentBox(lo, m), r = region(seed, level, lo, m, above(seed, level - 1, p.lo, p.n), false), f = pack(r.total, lo, m, lo, m); clear(); return f; };
  // the bulk motion is followed, so that the right matter fills the box
  const near = at(centre.map(c => Math.floor(c / h) - 2) as Vec3, 5), shift = [1, 2, 3].map(a => near.data[a]!.reduce((s, v) => s + v, 0) / near.data[a]!.length * near.scale[a]! * D);
  const m = Math.ceil(1.7 * across / h) + 4, lo = centre.map((c, a) => Math.floor((c - shift[a]!) / h) - (m >> 1)) as Vec3, f = at(lo, m);
  // each point stands for two by two by two: six-point interpolation half way between
  const fine = 2 * (m - 6), nodes = Array.from({ length: fine }, (_, i) => ({ c: 3 + (i >> 1), w: i & 1 ? [3, -25, 150, 150, -25, 3].map(v => v / 256) : null })), k = n / across, grid = new Float32Array(n ** 3), weight = (h / 2 * k) ** 3;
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
      const g = [x, y, w].map((i, a) => (((lo[a]! + 3) * 2 + i) * h / 2 + p[a]! - centre[a]! + across / 2) * k - .5), i = Math.floor(g[0]!), j = Math.floor(g[1]!), l = Math.floor(g[2]!);
      if (i < 0 || j < 0 || l < 0 || i >= n - 1 || j >= n - 1 || l >= n - 1) continue;
      const u = g[0]! - i, v = g[1]! - j, s = g[2]! - l, o = (i * n + j) * n + l;
      for (let q = 0; q < 8; q++) grid[o + (q & 1 ? n * n : 0) + (q & 2 ? n : 0) + (q >> 2)]! += weight * (q & 1 ? u : 1 - u) * (q & 2 ? v : 1 - v) * (q >> 2 ? s : 1 - s);
    }
  }
  return blurred(grid, n);
}
/** Hydrogen atoms a cm^3 today (cosmology.py NH0). */
export const NH0 = 1.123e-5 * OB * H * H * (1 - .245);
export function siteOf(photons = BUBBLE.photons): Site {
  const { z, across, centre: _, ...b } = BUBBLE; void _;
  return { at: [.5, .5, .5], core: [0, 0, 0, 0, 0], threads: b.threads, seed: b.seed, n0: NH0 * (1 + z) ** 3, across: across / (1 + z) * 3.0857e24, photons, seconds: b.years * 3.156e7, clump: b.clump, axis: [0, 0, 1], cosine: 1 };
}
/** What the picture needs: the gas, and the light's reach in each direction. */
export function bubble(seed: number) {
  const gas = gasBlock(seed, BUBBLE.centre, BUBBLE.across, BUBBLE.level, BUBBLE.z, CELLS);
  return { gas, front: fronts(siteOf(), gas, CELLS, 0, FRONT.a) };
}


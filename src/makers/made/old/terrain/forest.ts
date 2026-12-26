// @ts-nocheck
// The old makers' own text (cloud/buildings 18d744f11, photoreal/tools/objects/terrain/forest.ts): only where it imports from is changed, and what it asked of files. Do not edit; ask it from outside.
// Trees over a height map: spired conifers, broad crowns and low scrub, each tree its own size, shape and shade. Stands thin out by losing trees, never by a line.
import { hash4, sat, smooth } from '../planet-surfaces/core.ts';
import { flat, space } from '../../../land/terrain/noise';
import { COST } from './face.ts';

export interface Wood { /** Full height, m. */ H: number; /** Share of conifers. */ spire: number; seed: number }
/** What stands here: h above ground (0 none), tone -0.5..0.5 of this tree, lit 0..1 from skirt to tip, kind 0 none 1 spire 2 broad 3 scrub, floor: how dark the ground between is. */
export const tree = { h: 0, tone: 0, lit: 0, kind: 0, floor: 1, seen: 0 };
/** Density with clearings of every size (area falls with size, none favoured), thinner on steep and on dry ground. d: 0..1 from the map. */
export function stand(d: number, x: number, y: number, slope: number, seed: number, fp: number): number {
  if (d <= 0.004) return 0; let v = 0; for (let l = 640, a = 0.42, k = 0; k < 6 && l > 2 * fp; k++, l *= 0.41, a *= 0.8) { COST.noise++; v += a * flat(x / l, y / l, seed + k); }
  return sat(d * 1.12 + (0.52 * v) * (1 - Math.abs(2 * d - 1) * 0.55)) * smooth(1.9, 0.9, slope) * smooth(0, 0.12, d);
}
/** The wood from far off, once single trees are smaller than a pixel: canopy height and patches; tree.kind is 0 on the share of pixels that see the ground.
 *  Near, it only says how dark the ground between the trees is; the trees themselves are treeGap. */
export function canopy(W: Wood, x: number, y: number, dens: number, fp: number): void {
  COST.trees++; tree.h = 0; tree.kind = 0; tree.floor = 1; tree.lit = 0; tree.tone = 0; const D = W.H * 0.42, far = fp >= 0.5 * D; tree.seen = far ? 0 : 1; if (dens <= 0.004) return; tree.floor = 1 - 0.55 * dens; if (!far) return;
  let wide = 0; for (let l = 290, a = 0.34, k = 0; k < 4 && l > 2 * fp; k++, l *= 0.36, a *= 0.85) { COST.noise++; wide += a * flat(x / l, y / l, W.seed + 20 + k); }
  COST.hash++; if ((hash4(Math.floor(x / fp * 1.3), Math.floor(y / fp * 1.3), 9, W.seed) & 1023) / 1024 > dens * 1.08) return; tree.kind = 2; tree.h = dens * W.H * 0.55 * (1 + 0.45 * wide); tree.lit = 0.6; tree.tone = wide;
}
/** Clearance in metres to the nearest crown or trunk, for a point h above the ground; never more than half a cell. Sets tree to the nearest one. Crowns are solids in
 *  space: tiers of drooping boughs on conifers, several rounded masses on broad trees, clear stems and shade below. */
export function treeGap(W: Wood, x: number, y: number, h: number, dens: number, fp: number): number {
  tree.kind = 0; const D = W.H * 0.42; if (dens <= 0.004 || fp >= 0.5 * D) return 1e9; if (h > 1.14 * W.H) return h - 1.13 * W.H + 0.3; COST.trees++; tree.seen = 1; best = 0.28 * D;
  crowns(W, x, y, h, D, dens * 1.05, 1, fp, W.seed); if (dens < 0.93 && h < 0.42 * W.H) { best = Math.min(best, 0.14 * D); crowns(W, x, y, h, D * 0.46, 0.55 * dens * (1 - 0.6 * dens) + 0.02 * smooth(0, 0.2, dens), 0.34, fp, W.seed + 9); } else if (dens < 0.93) best = Math.min(best, h - 0.385 * W.H); return best;
}
let best = 0;
function crowns(W: Wood, x: number, y: number, h: number, D: number, p: number, k: number, fp: number, seed: number): void {
  const gx = x / D, gy = y / D, i0 = Math.floor(gx), j0 = Math.floor(gy);
  for (let j = j0 - 1; j < j0 + 2; j++) for (let i = i0 - 1; i < i0 + 2; i++) {
    COST.hash++; const a = hash4(i, j, 7, seed); if ((a & 1023) / 1024 > p) continue; const X = (gx - i - 0.5 - 0.84 * (((a >>> 10) & 1023) / 1023 - 0.5)) * D, Y = (gy - j - 0.5 - 0.84 * (((a >>> 20) & 1023) / 1023 - 0.5)) * D, l = Math.hypot(X, Y); if (l > 0.85 * D + best) continue;
    const g = hash4(j, i, 8, seed), u = (b: number) => ((g >>> b) & 255) / 255, T = W.H * k * (0.5 + 0.62 * u(0) ** 0.7), spire = u(8) < W.spire, scrub = k < 1 && u(16) < 0.6, id = g & 1023, q = h / T; let d: number, kind: number, lump: number;
    if (spire && !scrub) { const R = D * (0.36 + 0.18 * u(24)), b = (0.05 + 0.13 * u(12) * (k < 1 ? 0.3 : 1)) * T; kind = 1; lump = 0.16 * R;
      if (h > T) d = Math.hypot(l, h - T); else { let r = R * (1 - q) ** 0.82 * (0.55 + 0.45 * smooth(b / T, b / T + 0.16, q)); if (fp < 0.05 * T) { const t = q * (15 + 7 * u(4)) + 0.25 * Math.sin(Math.atan2(Y, X) * 2 + id), n = Math.floor(t), f = t - n, an = Math.atan2(Y, X); r *= 1.08 - 0.42 * f + 0.15 * Math.sin(an * 7 + n * 2.4 + id) * (1 - f); } d = l - r; if (h < b) d = Math.min(l - 0.011 * T * (1.4 - q), Math.hypot(Math.max(d, 0), b - h)); } }
    else { const R = D * (scrub ? 0.5 : 0.52 + 0.24 * u(24)); kind = scrub ? 3 : 2; lump = 0.2 * R; d = scrub ? 1e9 : Math.max(l - 0.016 * T, h - 0.7 * T); for (let m = 0; m < (scrub ? 3 : 6); m++) { const am = m * 1.257 + id, rm = m ? R * 0.52 : 0, r = R * (m ? 0.44 + 0.18 * ((g >>> (m * 3)) & 7) / 7 : 0.60), rz = r * (scrub ? 0.7 : 0.86), z = (scrub ? 0.42 : m ? 0.52 + 0.20 * ((g >>> (m * 3 + 4)) & 7) / 7 : 0.80) * T, qx = X - rm * Math.cos(am), qy = Y - rm * Math.sin(am), qz = (h - z) * r / rz; d = Math.min(d, (Math.hypot(qx, qy, qz) - r) * 0.86); } }
    if (d < 1.8 * lump) { for (let s = lump * 2.1, m = 0, a = 0.62; m < 4 && s > 2 * fp; m++, s *= 0.4, a *= 1.0) { COST.noise++; d += a * s * 0.32 * space(x / s, y / s, h / s, seed + 2 + m); } d *= 0.62; } else d = (d - 1.35 * lump) * 0.62;
    if (d < best) { best = d; tree.kind = kind; tree.tone = u(4) - 0.5; tree.lit = sat(0.25 + 0.75 * q) * (0.6 + 0.4 * sat(l / (0.3 * D))); tree.h = T; }
  }
}
/** Factors on a canopy colour. Far away: stands of other kinds and ages, lighter or darker in patches of every size. Near, for a tree: conifers darker and bluer, broad crowns lighter and yellower, scrub greyer; brighter toward the tip. */
export function leafTint(o: number[]): number { const a = tree.tone; if (tree.seen <= 0) { o[0] = 1 + 0.42 * a; o[1] = 1 + 0.30 * a; o[2] = 1 + 0.12 * a; return 1; } const l = 0.62 + 0.75 * tree.lit; const c = tree.kind === 1 ? [0.80, 0.88, 0.98] : tree.kind === 3 ? [1.55, 1.4, 1.35] : [1.18, 1.14, 0.92]; o[0] = c[0]! * l * (1 + 0.5 * a); o[1] = c[1]! * l * (1 + 0.28 * a); o[2] = c[2]! * l * (1 + 0.1 * a); return l; }

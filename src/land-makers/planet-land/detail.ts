// Ground finer than the maps: gullies that run down the mapped slope and branch, ledges of hard beds, broken rock.
import { type V3, cross, dot, hash4, len, scale, shown, smooth, unit } from '../planet-surfaces/core.ts';

/** Stripes across `side` (unit, along the contour) of wavelength l: a phase that is random from cell to cell but
 *  locally one wave. After phasor noise (Tricard 2019) and its cheap cousins; our own form. Returns cos, sets sine. */
export let sine = 0;
export function stripes(p: V3, side: V3, l: number, seed: number): number {
  const S = 1.9 * l, x = p[0] / S, y = p[1] / S, z = p[2] / S, ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), k = S / l; let a = 0, b = 0;
  const x0 = x - ix > 0.5 ? 0 : -1, y0 = y - iy > 0.5 ? 0 : -1, z0 = z - iz > 0.5 ? 0 : -1;
  for (let c = z0; c <= z0 + 1; c++) for (let e = y0; e <= y0 + 1; e++) for (let g = x0; g <= x0 + 1; g++) {
    const h = hash4(ix + g, iy + e, iz + c, seed), dx = x - ix - g - 0.5 - 0.3 * ((h & 255) / 255 - 0.5), dy = y - iy - e - 0.5 - 0.3 * (((h >>> 8) & 255) / 255 - 0.5), dz = z - iz - c - 0.5 - 0.3 * (((h >>> 16) & 255) / 255 - 0.5), r = dx * dx + dy * dy + dz * dz; if (r > 1.35) continue;
    const w = (1 - r / 1.35) ** 2, q = 6.2831853 * ((dx * side[0] + dy * side[1] + dz * side[2]) * k + (h >>> 24) / 256); a += w * Math.cos(q); b += w * Math.sin(q);
  }
  const m = Math.hypot(a, b) + 0.12; sine = b / m; return a / m;
}
/** Height to add for gullies from wavelength l0 down to the texel. g: slope vector of the mapped ground (3D, per metre).
 *  The slope left out below the texel is returned in lostSlope. */
export let lostSlope = 0;
export function gullies(p: V3, n: V3, g: V3, l0: number, texel: number, lmin: number, seed: number, strength: number): number {
  let h = 0, G: V3 = [g[0], g[1], g[2]]; lostSlope = 0; const s0 = len(g), on = smooth(0.12, 0.55, s0) * strength; if (on <= 0.01) return 0;
  for (let l = l0, o = 0; l > lmin; l /= 2.15, o++) {
    const w = shown(l, texel), s = len(G); if (s < 0.02) break; const a = 0.085 * l * Math.min(s, 1.1) * on * (o ? 0.8 : 1);
    if (w < 1) lostSlope += (1 - w * w) * 19.7 * (a / l) ** 2 * 0.5;
    if (w <= 0) { if (l < texel / 6) break; continue; }
    const side = unit(cross(n, G)), c = stripes(p, side, l, seed + o * 13), v = c * (0.72 + 0.28 * c);       // narrow gullies, rounder ribs
    h += w * a * v; const d = -w * a * 6.2832 / l * sine * (0.72 + 0.56 * c); G = [G[0] + side[0] * d, G[1] + side[1] * d, G[2] + side[2] * d];
  }
  return h;
}
void dot; void scale;

/** A nebula's light as atlas tiles, and how the march reads them (CPU twin of pn-march.wgsl). */
import { drawNebula, nebulaMap, octUv, PN_POWER, type Nebula } from '../physics/planetary/shape';
import { f16BitsToF32 } from '../procedural-half';
import { f32ToF16Bits } from '../types';

export interface PnTexels { n: number; m: number; rOutPc: number; rmsPc: number; width: number; height: number; cols: number; texels: Uint16Array<ArrayBuffer> }
/** pc per unit of the shape: a catalogue radius is the main shell's outer edge. */
export const shapePc = (N: Nebula) => N.radiusPc / N.edge;

/** Radial slices side by side, each n x n directions with a one-texel border folded over the octahedron's edges. */
export function pnTexels(id: number, n: number, m: number, across = 2048): PnTexels {
  const N = drawNebula(id), map = nebulaMap(N, n, m), pc = shapePc(N), w = n + 2, cols = Math.min(m, Math.floor(across / w)), rows = Math.ceil(m / cols);
  const width = cols * w, height = rows * w, texels = new Uint16Array(4 * width * height);
  for (let k = 0; k < m; k++) for (let j = -1; j <= n; j++) for (let i = -1; i <= n; i++) {
    // Past an edge the map continues at the mirrored place on the same edge.
    let a = i, b = j;
    if (a < 0 || a >= n) { a = Math.min(n - 1, Math.max(0, a)); b = n - 1 - b; }
    if (b < 0 || b >= n) { b = Math.min(n - 1, Math.max(0, b)); a = n - 1 - a; }
    const s = 4 * ((k * n + b) * n + a), t = 4 * ((Math.floor(k / cols) * w + j + 1) * width + (k % cols) * w + i + 1);
    for (let c = 0; c < 4; c++) texels[t + c] = f32ToF16Bits(map.light[s + c]!);
  }
  return { n, m, rOutPc: N.rOut * pc, rmsPc: map.rms * N.rOut * pc, width, height, cols, texels };
}

type V3 = [number, number, number];
/** Light per unit volume (unit ball) at p (rOut = 1), filtered as the march filters it. */
export function pnRead(t: PnTexels, p: V3): V3 {
  const r = Math.hypot(...p); if (r >= 1) return [0, 0, 0];
  const uv = octUv(r > 1e-9 ? [p[0] / r, p[1] / r, p[2] / r] : [0, 0, 1]), q = Math.min(t.m - 1, Math.max(0, r ** (1 / PN_POWER) * t.m - 0.5)), k0 = Math.floor(q), out: V3 = [0, 0, 0];
  const x = uv[0] * t.n + 0.5, y = uv[1] * t.n + 0.5, i = Math.floor(x), j = Math.floor(y), w = t.n + 2;
  for (const [k, wk] of [[k0, 1 - q + k0], [Math.min(t.m - 1, k0 + 1), q - k0]] as const) if (wk > 0) for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
    const g = wk * (a ? x - i : 1 - x + i) * (b ? y - j : 1 - y + j), o = 4 * ((Math.floor(k / t.cols) * w + j + b) * t.width + (k % t.cols) * w + i + a);
    for (let c = 0; c < 3; c++) out[c]! += g * f16BitsToF32(t.texels[o + c]!);
  }
  return out;
}
/** Steps the march takes through a chord (both in pc) at pixel px; PN_STEP and PN_STEPS in the shader. */
/** rmsPc: radius that holds the light; faint far lobes make a map much wider than that, and steps must not pass over its heart. */
export const pnSteps = (chord: number, rOutPc: number, px: number, rmsPc = Infinity) => Math.min(40, Math.max(4, Math.ceil(chord / Math.max(Math.min(1.5 * px, 0.4 * rmsPc), 0.03 * rOutPc))));
/** Light of a line of sight at offset (x, y) pc along z, per pc^2 for unit luminosity in each group. */
export function pnChord(t: PnTexels, x: number, y: number, px: number, jitter = 0.5): V3 {
  const R = t.rOutPc, h2 = R * R - x * x - y * y, out: V3 = [0, 0, 0]; if (h2 <= 0) return out;
  const h = Math.sqrt(h2), n = pnSteps(2 * h, R, px, t.rmsPc), ds = 2 * h / n;
  for (let i = 0; i < n; i++) { const e = pnRead(t, [x / R, y / R, (-h + (i + jitter) * ds) / R]); for (let c = 0; c < 3; c++) out[c]! += e[c]! * ds / R ** 3; }
  return out;
}

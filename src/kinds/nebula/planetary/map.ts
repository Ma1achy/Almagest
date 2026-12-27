/** A nebula's light as atlas tiles, and how the march reads them (CPU twin of pn-march.wgsl). */
import { drawNebula, nebulaMap, octUv, PN_POWER, sliceVolumes, texelShare, type Nebula } from '../../../makers/galaxy/physics/planetary/shape';
import { f16BitsToF32 } from '../../../makers/galaxy/presets/procedural/half';
import { f32ToF16Bits } from '../../../makers/galaxy/types';

export interface PnTexels { n: number; m: number; rOutPc: number; rmsPc: number; texels: Uint16Array<ArrayBuffer>;
  /** The same light on PN_COARSE directions and radii, for a nebula of few pixels. */
  coarse: Uint16Array<ArrayBuffer> }
/** Texels hold the light over this: the densest knots go past 65504, where a half float ends. PN_UNIT in the shader. */
export const PN_UNIT = 64;
export const PN_COARSE = { n: 32, m: 20 } as const;
/** pc per unit of the shape: a catalogue radius is the main shell's outer edge. */
export const shapePc = (N: Nebula) => N.radiusPc / N.edge;

/** m radial slices on top of one another, each n x n directions with a one-texel border folded over the octahedron's edges. */
function pack(light: Float32Array, n: number, m: number) {
  const w = n + 2, texels = new Uint16Array(4 * w * w * m);
  for (let k = 0; k < m; k++) for (let j = -1; j <= n; j++) for (let i = -1; i <= n; i++) {
    // Past an edge the map continues at the mirrored place on the same edge.
    let a = i, b = j;
    if (a < 0 || a >= n) { a = Math.min(n - 1, Math.max(0, a)); b = n - 1 - b; }
    if (b < 0 || b >= n) { b = Math.min(n - 1, Math.max(0, b)); a = n - 1 - a; }
    const s = 4 * ((k * n + b) * n + a), t = 4 * ((k * w + j + 1) * w + i + 1);
    for (let c = 0; c < 4; c++) texels[t + c] = f32ToF16Bits(light[s + c]! / PN_UNIT);
  }
  return texels;
}
/** Means over blocks of cells by the volume each stands for; every channel keeps its whole. */
function shrink(light: Float32Array, n0: number, m0: number, n: number, m: number) {
  const f = n0 / n, g = m0 / m, out = new Float32Array(4 * n * n * m), from = sliceVolumes(m0), to = sliceVolumes(m), before = [0, 0, 0, 0], after = [0, 0, 0, 0];
  if (f % 1 || g % 1) throw new RangeError(`${n0} x ${m0} does not fold into ${n} x ${m}`);
  for (let k = 0; k < m; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = 4 * ((k * n + j) * n + i), s = [0, 0, 0, 0]; let w = 0;
    for (let c = 0; c < g; c++) for (let b = 0; b < f; b++) for (let a = 0; a < f; a++) {
      const x = i * f + a, y = j * f + b, z = k * g + c, v = texelShare(x, y, n0) * from[z]!, q = 4 * ((z * n0 + y) * n0 + x); w += v;
      for (let h = 0; h < 4; h++) s[h]! += v * light[q + h]!;
    }
    const v = texelShare(i, j, n) * to[k]!;
    for (let h = 0; h < 4; h++) { out[o + h] = s[h]! / w; before[h]! += s[h]!; after[h]! += v * out[o + h]!; }
  }
  for (let q = 0; q < out.length; q++) out[q]! *= before[q & 3]! / Math.max(after[q & 3]!, 1e-30);
  return out;
}
export function pnTexels(id: number, n: number, m: number): PnTexels {
  const N = drawNebula(id), map = nebulaMap(N, n, m), pc = shapePc(N), C = PN_COARSE, folds = n % C.n === 0 && m % C.m === 0;
  return { n, m, rOutPc: N.rOut * pc, rmsPc: map.rms * N.rOut * pc, texels: pack(map.light, n, m), coarse: folds ? pack(shrink(map.light, n, m, C.n, C.m), C.n, C.m) : new Uint16Array(0) };
}

type V3 = [number, number, number];
/** Light per unit volume (unit ball) at p (rOut = 1), filtered as the march filters it. */
export function pnRead(t: PnTexels, p: V3): V3 {
  const r = Math.hypot(...p); if (r >= 1) return [0, 0, 0];
  const uv = octUv(r > 1e-9 ? [p[0] / r, p[1] / r, p[2] / r] : [0, 0, 1]), q = Math.min(t.m - 1, Math.max(0, r ** (1 / PN_POWER) * t.m - 0.5)), k0 = Math.floor(q), out: V3 = [0, 0, 0];
  const x = uv[0] * t.n + 0.5, y = uv[1] * t.n + 0.5, i = Math.floor(x), j = Math.floor(y), w = t.n + 2;
  for (const [k, wk] of [[k0, 1 - q + k0], [Math.min(t.m - 1, k0 + 1), q - k0]] as const) if (wk > 0) for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
    const g = wk * (a ? x - i : 1 - x + i) * (b ? y - j : 1 - y + j), o = 4 * ((k * w + j + b) * w + i + a);
    for (let c = 0; c < 3; c++) out[c]! += g * PN_UNIT * f16BitsToF32(t.texels[o + c]!);
  }
  return out;
}
/** Steps the march takes through a chord (both in pc) at pixel px; PN_STEP and PN_STEPS in the shader. */
/** rmsPc: radius that holds the light; faint far lobes make a map much wider than that, and steps must not pass over its heart. */
export const pnSteps = (chord: number, rOutPc: number, px: number, rmsPc = Infinity) => Math.min(32, Math.max(8, Math.ceil(chord / Math.max(Math.min(1.5 * px, 0.4 * rmsPc), 0.04 * rOutPc))));
/** Light of a line of sight at offset (x, y) pc along z, per pc^2 for unit luminosity in each group. */
export function pnChord(t: PnTexels, x: number, y: number, px: number, jitter = 0.5): V3 {
  const R = t.rOutPc, h2 = R * R - x * x - y * y, out: V3 = [0, 0, 0]; if (h2 <= 0) return out;
  const h = Math.sqrt(h2), n = pnSteps(2 * h, R, px, t.rmsPc), ds = 2 * h / n;
  for (let i = 0; i < n; i++) { const e = pnRead(t, [x / R, y / R, (-h + (i + jitter) * ds) / R]); for (let c = 0; c < 3; c++) out[c]! += e[c]! * ds / R ** 3; }
  return out;
}

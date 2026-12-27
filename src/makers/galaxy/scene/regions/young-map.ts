/**
 * Where the light of a galaxy's young stars lies in its disc, on a face-on
 * map: knots under 10 Myr and the older skirt (populations 5 and 7 of
 * stellar-spectra.wgsl). A gas disc has its own groups (makers/galaxy/physics/stars/young.ts);
 * other hosts lay down their catalogue rows.
 */
import { atOnce } from '../../slices';
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, SplatComponent, Word, metaArchetype, metaComponent } from '../../../../generated/abi';
import { VolumeKind } from '../../types';
import { KNOT_LIFE } from '../../physics/galaxy-model';
import type { VtPlace } from '../placement';

/** Unpack a binary16. */
export const half = (h: number) => {
  const e = (h >> 10) & 31, m = h & 1023, s = h & 32768 ? -1 : 1;
  return e ? s * 2 ** (e - 15) * (1 + m / 1024) : s * 2 ** -14 * m / 1024;
};

/** Population of a row by its age: knots (5) and skirt (7) under 100 Myr, the disc's other stars under (6) and over (3) 1 Gyr.
 * The margins take in the rounding of the packed age. Same rule as stellar-spectra.wgsl population_aged. */
export function youngClass(pop: number, id: number, logAge: number): number {
  if (pop === 5 || (pop === 3 && id % 5 === 3 && logAge < 8.002)) return logAge < Math.log10(KNOT_LIFE) + 6 ? 5 : 7;
  return pop === 3 && logAge < 9.002 ? 6 : pop;
}

/** Rows of x, y, sigma, and the shares of the knots' and of the skirt's light (each adds to 1). */
export function youngSources(splats: Float32Array, count: number, system: number, systems: number, place: VtPlace): Float32Array {
  const words = new Uint32Array(splats.buffer, splats.byteOffset, splats.length), out: number[] = [];
  const total = [0, 0], r = place.rotation;
  for (let i = 0; i < count; i++) {
    const o = i * STRIDE, meta = words[o + Word.meta]!, amp = splats[o + Word.log_amp]!, seed = words[o + Word.seed_id]!;
    if (amp < -16 || Math.min(seed >>> 24, systems - 1) !== system) continue;
    const part = metaComponent(meta), kind = metaArchetype(meta);
    const pop = youngClass(part === SplatComponent.CLUMP && kind === VolumeKind.CLUSTER ? 5
      : part === SplatComponent.DISC && kind === VolumeKind.STELLAR ? 3 : -1, seed & 0xffffff, half(words[o + Word.spec01]! & 0xffff));
    if (pop !== 5 && pop !== 7) continue;
    const d = [0, 1, 2].map(k => splats[o + k]! - place.centre[k]!);
    const [x, y] = [0, 1].map(k => (r[3 * k]! * d[0]! + r[3 * k + 1]! * d[1]! + r[3 * k + 2]! * d[2]!) / place.scale) as [number, number];
    const light = amp > 20 ? amp : Math.log1p(Math.exp(amp)), c = pop === 5 ? 0 : 1;
    const s = Math.cbrt([0, 1, 2].reduce((v, k) => v * splats[o + Word.scale + k]!, 1)) / place.scale;
    out.push(x, y, c ? Math.max(s, .03) : s, c ? 0 : light, c ? light : 0);
    total[c]! += light;
  }
  const rows = Float32Array.from(out);
  for (let i = 0; i < rows.length; i += 5) { rows[i + 3]! /= total[0] || 1; rows[i + 4]! /= total[1] || 1; }
  return rows;
}

const KX = new Float32Array(4096), KY = new Float32Array(4096);
/** Gaussian of unit sum about c (texels), 3 sigma each way, at most n texels: the first texel and their number. */
function kernel(k: Float32Array, c: number, s: number, n: number): [number, number] {
  const lo = Math.ceil(c - 3 * s), m = Math.max(0, Math.min(Math.floor(c + 3 * s) - lo + 1, n));
  let sum = 0;
  for (let i = 0; i < m; i++) sum += k[i] = Math.exp(-.5 * ((lo + i - c) / s) ** 2);
  for (let i = 0; i < m; i++) k[i]! /= sum;
  return [lo, m];
}

/** Add one Gaussian (texel units) of unit sum times `w` to channels `first`... of a map of `of`; x clamps or wraps. */
function lay(map: Float32Array, of: number, first: number, nx: number, ny: number, x: number, y: number, sx: number, sy: number, w: readonly number[], wrap: boolean) {
  const [x0, mx] = kernel(KX, x, sx, nx), [y0, my] = kernel(KY, y, sy, ny);
  for (let q = 0; q < my; q++) {
    const j = y0 + q;
    if (j < 0 || j >= ny) continue;
    for (let p = 0; p < mx; p++) {
      const i = wrap ? (((x0 + p) % nx) + nx) % nx : x0 + p;
      if (i < 0 || i >= nx) continue;
      const k = of * (j * nx + i) + first, g = KX[p]! * KY[q]!;
      for (let e = 0; e < w.length; e++) map[k + e]! += g * w[e]!;
    }
  }
}

/**
 * On n x n texels over [-half, half]. `light` per unit area: two channels, knots and skirt. `tall`: four, that light times
 * height and times height squared for the knots, then the skirt (`stand` of makers/galaxy/physics/stars/young.ts; 0 without it).
 */
export interface YoungFace { light: Float32Array<ArrayBuffer>; tall: Float32Array<ArrayBuffer> }
export const youngFace = (rows: Float32Array, n: number, half: number, stand?: Float32Array): YoungFace => atOnce(youngFaceSteps(rows, n, half, stand));
export function* youngFaceSteps(rows: Float32Array, n: number, half: number, stand?: Float32Array): Generator<void, YoungFace> {
  // Six channels: light, light x height, light x height^2 of the knots, then of the skirt.
  const map = new Float32Array(6 * n * n), texel = 2 * half / n, m = n / 2, wide = new Float32Array(6 * m * m), w = [0, 0, 0];
  for (let i = 0; i < rows.length / 5; i++) {
    if (!(i & 15)) yield;
    const o = 5 * i;
    // What is wide enough goes on a map of half the detail.
    const s = Math.max(rows[o + 2]! / texel, .7), z = s > 2.2 ? 2 : 1;
    for (const c of [0, 1]) {
      const l = rows[o + 3 + c]! / (texel * z) ** 2;
      if (!l) continue;
      w[0] = l; w[1] = stand ? l * stand[2 * i]! : 0; w[2] = stand ? l * stand[2 * i + 1]! : 0;
      lay(z > 1 ? wide : map, 6, 3 * c, n / z, n / z, (rows[o]! + half) / (texel * z) - .5, (rows[o + 1]! + half) / (texel * z) - .5, s / z, s / z, w, false);
    }
  }
  const light = new Float32Array(2 * n * n), tall = new Float32Array(4 * n * n);
  for (let j = 0, k = 0; j < n; j++) {
    if (!(j & 15)) yield;
    const y = (j - .5) / 2, y0 = Math.floor(y), a = Math.max(y0, 0) * m, b = Math.min(y0 + 1, m - 1) * m, f = y - y0;
    for (let i = 0; i < n; i++, k++) {
      const x = (i - .5) / 2, x0 = Math.floor(x), c = Math.max(x0, 0), d = Math.min(x0 + 1, m - 1), g = x - x0;
      const p = 6 * (a + c), q = 6 * (a + d), r = 6 * (b + c), t = 6 * (b + d), wp = (1 - f) * (1 - g), wq = (1 - f) * g, wr = f * (1 - g), wt = f * g;
      const v = (e: number) => map[6 * k + e]! + wp * wide[p + e]! + wq * wide[q + e]! + wr * wide[r + e]! + wt * wide[t + e]!;
      light[2 * k] = v(0); light[2 * k + 1] = v(3);
      tall[4 * k] = v(1); tall[4 * k + 1] = v(2); tall[4 * k + 2] = v(4); tall[4 * k + 3] = v(5);
    }
  }
  return { light, tall };
}

/** The same on azimuth x log radius (from r0 over `ln` e-folds). */
export function youngPolar(rows: Float32Array, na: number, nr: number, r0: number, ln: number): Float32Array<ArrayBuffer> {
  const map = new Float32Array(2 * na * nr), da = 2 * Math.PI / na, dr = ln / nr;
  for (let i = 0; i < rows.length; i += 5) {
    const r = Math.max(Math.hypot(rows[i]!, rows[i + 1]!), r0), s = rows[i + 2]! / r;
    lay(map, 2, 0, na, nr, Math.atan2(rows[i + 1]!, rows[i]!) / da - .5, Math.log(r / r0) / dr - .5, Math.max(s / da, .7), Math.max(s / dr, .7),
      [rows[i + 3]!, rows[i + 4]!], true);
  }
  for (let j = 0; j < nr; j++) {
    const area = r0 ** 2 * Math.exp(2 * ln * j / nr) * (Math.exp(2 * dr) - 1) / 2 * da;
    for (let k = 2 * j * na; k < 2 * (j + 1) * na; k++) map[k]! /= area;
  }
  return map;
}

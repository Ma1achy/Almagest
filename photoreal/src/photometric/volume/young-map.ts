/**
 * Where the light of a galaxy's young stars lies in its disc, on a face-on
 * map: knots under 10 Myr and the older skirt (populations 5 and 7 of
 * stellar-spectra.wgsl). A gas disc has its own groups (physics/young-stars.ts);
 * other hosts lay down their catalogue rows.
 */
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, SplatComponent, Word, metaArchetype, metaComponent } from '../generated/abi';
import { VolumeKind } from '../types';
import { KNOT_LIFE } from '../physics/galaxy-model';
import type { VtPlace } from './placement';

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

/** Add one Gaussian (texel units) of unit sum times `w` to a map of vec2f; x clamps or wraps. */
function lay(map: Float32Array, nx: number, ny: number, x: number, y: number, sx: number, sy: number, w: [number, number], wrap: boolean) {
  const kernel = (c: number, s: number, n: number, around: boolean) => {
    const lo = Math.ceil(c - 3 * s), hi = Math.floor(c + 3 * s), at: number[] = [], v: number[] = [];
    for (let i = lo; i <= hi && at.length < n; i++) { at.push(around ? ((i % n) + n) % n : i); v.push(Math.exp(-.5 * ((i - c) / s) ** 2)); }
    const sum = v.reduce((a, b) => a + b, 0);
    return { at, v: v.map(q => q / sum) };
  };
  const a = kernel(x, sx, nx, wrap), b = kernel(y, sy, ny, false);
  b.at.forEach((j, q) => {
    if (j < 0 || j >= ny) return;
    a.at.forEach((i, p) => {
      if (i < 0 || i >= nx) return;
      const k = 2 * (j * nx + i), g = a.v[p]! * b.v[q]!;
      map[k]! += g * w[0]; map[k + 1]! += g * w[1];
    });
  });
}

/** Light per unit area on n x n texels over [-half, half]: two channels, knots and skirt. */
export function youngFace(rows: Float32Array, n: number, half: number): Float32Array<ArrayBuffer> {
  const map = new Float32Array(2 * n * n), texel = 2 * half / n, m = n / 2, wide = new Float32Array(2 * m * m);
  for (let i = 0; i < rows.length; i += 5) {
    // What is wide enough goes on a map of half the detail.
    const s = Math.max(rows[i + 2]! / texel, .7), z = s > 2.2 ? 2 : 1;
    lay(z > 1 ? wide : map, n / z, n / z, (rows[i]! + half) / (texel * z) - .5, (rows[i + 1]! + half) / (texel * z) - .5, s / z, s / z,
      [rows[i + 3]! / (texel * z) ** 2, rows[i + 4]! / (texel * z) ** 2], false);
  }
  for (let j = 0, k = 0; j < n; j++) {
    const y = (j - .5) / 2, y0 = Math.floor(y), a = Math.max(y0, 0) * m, b = Math.min(y0 + 1, m - 1) * m, f = y - y0;
    for (let i = 0; i < n; i++) {
      const x = (i - .5) / 2, x0 = Math.floor(x), c = Math.max(x0, 0), d = Math.min(x0 + 1, m - 1), g = x - x0;
      for (let e = 0; e < 2; e++, k++) {
        map[k]! += (1 - f) * ((1 - g) * wide[2 * (a + c) + e]! + g * wide[2 * (a + d) + e]!) + f * ((1 - g) * wide[2 * (b + c) + e]! + g * wide[2 * (b + d) + e]!);
      }
    }
  }
  return map;
}

/** The same on azimuth x log radius (from r0 over `ln` e-folds). */
export function youngPolar(rows: Float32Array, na: number, nr: number, r0: number, ln: number): Float32Array<ArrayBuffer> {
  const map = new Float32Array(2 * na * nr), da = 2 * Math.PI / na, dr = ln / nr;
  for (let i = 0; i < rows.length; i += 5) {
    const r = Math.max(Math.hypot(rows[i]!, rows[i + 1]!), r0), s = rows[i + 2]! / r;
    lay(map, na, nr, Math.atan2(rows[i + 1]!, rows[i]!) / da - .5, Math.log(r / r0) / dr - .5, Math.max(s / da, .7), Math.max(s / dr, .7),
      [rows[i + 3]!, rows[i + 4]!], true);
  }
  for (let j = 0; j < nr; j++) {
    const area = r0 ** 2 * Math.exp(2 * ln * j / nr) * (Math.exp(2 * dr) - 1) / 2 * da;
    for (let k = 2 * j * na; k < 2 * (j + 1) * na; k++) map[k]! /= area;
  }
  return map;
}

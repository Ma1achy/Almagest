/**
 * Where the light of a galaxy's associations lies in its disc: their own
 * catalogue rows (population 5 and its inner part 7 of stellar-spectra.wgsl),
 * laid on a face-on map. The smooth stellar field draws from it what the
 * camera does not resolve, so an association is in one place from every
 * distance.
 */
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, SplatComponent, Word, metaArchetype, metaComponent } from '../generated/abi';
import { VolumeKind } from '../types';
import type { VtPlace } from './placement';

/** Rows of x, y, sigma, and the shares of the outer and of the inner spectrum's light (each adds to 1). */
export function youngSources(splats: Float32Array, count: number, system: number, systems: number, place: VtPlace): Float32Array {
  const words = new Uint32Array(splats.buffer, splats.byteOffset, splats.length), out: number[] = [];
  const total = [0, 0], r = place.rotation;
  for (let i = 0; i < count; i++) {
    const o = i * STRIDE, meta = words[o + Word.meta]!, amp = splats[o + Word.log_amp]!;
    if (amp < -16 || metaComponent(meta) !== SplatComponent.CLUMP || metaArchetype(meta) !== VolumeKind.CLUSTER) continue;
    if (Math.min(words[o + Word.seed_id]! >>> 24, systems - 1) !== system) continue;
    const d = [0, 1, 2].map(k => splats[o + k]! - place.centre[k]!);
    const [x, y] = [0, 1].map(k => (r[3 * k]! * d[0]! + r[3 * k + 1]! * d[1]! + r[3 * k + 2]! * d[2]!) / place.scale) as [number, number];
    const light = amp > 20 ? amp : Math.log1p(Math.exp(amp));
    const t = Math.min(1, Math.max(0, (Math.hypot(x, y) - .33) / .4)), outer = t * t * (3 - 2 * t);
    const s = [0, 1, 2].reduce((v, k) => v * splats[o + Word.scale + k]!, 1);
    out.push(x, y, Math.cbrt(Math.max(s, 0)) / place.scale, light * outer, light * (1 - outer));
    total[0]! += light * outer; total[1]! += light * (1 - outer);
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

/** Light per unit area on n x n texels over [-half, half]: two channels, outer and inner spectrum. */
export function youngFace(rows: Float32Array, n: number, half: number): Float32Array<ArrayBuffer> {
  const map = new Float32Array(2 * n * n), texel = 2 * half / n;
  for (let i = 0; i < rows.length; i += 5) {
    const s = Math.max(rows[i + 2]! / texel, .7);
    lay(map, n, n, (rows[i]! + half) / texel - .5, (rows[i + 1]! + half) / texel - .5, s, s,
      [rows[i + 3]! / texel ** 2, rows[i + 4]! / texel ** 2], false);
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

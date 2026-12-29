import { log2, pow2, whole } from '../../../core/math/det';
import { latticeTerrain } from '../../../core/random/lattice.twin';
import { scaledUnit, len } from '../../../core/math/vec';
export { len };
export { dot, scale, add, cross } from '../../../core/math/vec';
import { smoothstep01 as smooth } from '../../../core/math/smooth';
export { smooth };
// source: cloud/planet-land-2 planet-surfaces/core.ts
export { Rand } from './rand';
import { gradientNoise3D } from './gradient';
export { gradientNoise3D, GradientNoiseRow } from './gradient';
import type { Vector3 } from '../../../core/physics/light/sunlight';

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export const unit = (a: Vector3): Vector3 => scaledUnit(a, len(a));

export function hash4(x: number, y: number, z: number, w: number): number { return latticeTerrain(x, y, z, w); }

// source: measured mean square gradient of noise
export const NOISE_G2 = 13.63;
export const slope: Vector3 = [0, 0, 0];
export function noise(x: number, y: number, z: number, seed: number, gradOut?: Vector3): number {
  return gradientNoise3D(x, y, z, seed, hash4, gradOut);
}

export const shown = (wave: number, texel: number) => smooth(2, 4, wave / texel);

export const lost = { v: 0 };
type Sampling = 'divide' | 'reciprocal';

function coordinate(value: number, wave: number, frequency: number, sampling: Sampling) {
  return sampling === 'divide' ? value / wave : value * frequency;
}

export function fbm(p: Vector3, l0: number, a0: number, H: number, texel: number, seed: number, lmin = 0.01, sampling: Sampling = 'divide'): number {
  const q = pow2(-H);
  let s = 0;
  for (let o = 0, l = l0, a = a0; l >= lmin; o++, l /= 2, a *= q) {
    const w = shown(l, texel);
    const slope = a / l;
    if (w > 0) {
      const f = 1 / l;
      const x = coordinate(p[0], l, f, sampling);
      const y = coordinate(p[1], l, f, sampling);
      const z = coordinate(p[2], l, f, sampling);
      s += w * a * noise(x + 0.37 * o, y + 0.71 * o, z + 0.13 * o, seed + o * 131);
    }
    if (w < 1) {
      const weight = (1 - w * w) * NOISE_G2;
      lost.v += sampling === 'divide' ? weight * (slope * slope) : weight * slope * slope;
      if (w === 0 && sampling === 'reciprocal') {
        // source: finite geometric sum of squared octave slopes with wavelength halving.
        const n = Math.max(0, Math.floor(log2(l / lmin))), r = pow2(2 * (1 - H));
        lost.v += NOISE_G2 * slope * slope * (Math.abs(r - 1) < 1e-9 ? n : r * (whole(r, n) - 1) / (r - 1));
        break;
      }
    }
  }
  return s;
}
export function ridges(p: Vector3, l0: number, a0: number, H: number, texel: number, seed: number, lmin: number, sampling: Sampling = 'divide'): number {
  const q = pow2(-H);
  let s = 0, gx = 0, gy = 0, gz = 0;
  for (let o = 0, l = l0, a = a0; l >= lmin && (sampling === 'divide' || o < 24); o++, l *= 0.49, a *= q) {
    const w = shown(l, texel), damp = 1 / (1 + 1.6 * (gx * gx + gy * gy + gz * gz));
    if (w > 0) {
      const f = 1 / l;
      const x = coordinate(p[0], l, f, sampling);
      const y = coordinate(p[1], l, f, sampling);
      const z = coordinate(p[2], l, f, sampling);
      const n = noise(x + o * 0.7, y + o * 0.3, z, seed + o * 57, slope);
      const r = Math.sqrt(n * n + 0.01), g = -n / r * a / l;
      s += w * damp * a * (0.8 - r);
      gx += g * slope[0]; gy += g * slope[1]; gz += g * slope[2];
    }
    if (w < 1) { const sl = a / l; lost.v += (1 - w * w) * NOISE_G2 * sl * sl * 0.45; }
    if (sampling === 'reciprocal' && w === 0 && l < texel / 8) break;
  }
  return s;
}

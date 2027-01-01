import * as det from '../../../math/det';
import { W_M2_HZ_PER_NMGY } from '../planck';
import { lightSpeedMS } from '../../constants';
import type { Bands } from './bands';
import type { Vector3 } from '../sunlight';

// source: cloud/stars-look-3, cloud/compact-look-4
export type Lines = readonly (readonly [um: number, share: number])[];
// source: Balmer lines of thin gas ionised by a hot star (Osterbrock's case B: 2.86, 1, .47).
export const HYDROGEN: Lines = [[.65628, 1], [.48613, .35], [.43405, .164]];
export const HELIUM_II: Lines = [[.46857, 1], [.54115, .08]];
// source: H-alpha with [N II] beside it; the green pair of oxygen.
export const NEBULA_RED: Lines = [[.65628, 1], [.6583, .5], [.48613, .2]], OXYGEN: Lines = [[.50068, 1], [.49589, .335]];
const BROAD = .06, C = lightSpeedMS;
export function lineShare(bands: Bands, lines: Lines): Vector3 {
  return [0, 1, 2].map(c => {
    const own = bands.widths?.[c], wide = own != null ? Math.max(own / 2.355, 2e-4) : BROAD, all = bands.channels[c]!.reduce((a, [, w]) => a + Math.abs(w), 0);
    return Math.max(0, bands.channels[c]!.reduce((a, [um, w]) => a + w * lines.reduce((s, [at, k]) => s + k * det.exp(-.5 * det.whole((det.log(at * (1 + bands.z) / um) / wide), 2)), 0), 0) / Math.max(all, 1e-30));
  }) as Vector3;
}
// source: cloud/planet-giants bands.py (night)
export function linesIn(bands: Bands, lines: readonly (readonly [um: number, watts: number])[]): Vector3 {
  const sumOf = (ch: Bands['channels'][number]): number => {
    const at = [...ch].sort((a, b) => a[0] - b[0]), nu = (um: number) => C / (um * 1e-6); let sum = 0;
    for (const [um, watts] of lines) {
      const seen = um * (1 + bands.z);
      at.forEach(([x, w], i) => { const a = i ? .5 * (at[i - 1]![0] + x) : at[1] ? x - .5 * (at[1]![0] - x) : .95 * x, b = at[i + 1] ? .5 * (at[i + 1]![0] + x) : i ? x + .5 * (x - at[i - 1]![0]) : 1.05 * x; if (seen >= a && seen < b) sum += w * watts / (nu(a) - nu(b)) / W_M2_HZ_PER_NMGY / det.whole((1 + bands.z), 3); });
    }
    return sum;
  };
  return [sumOf(bands.channels[0] ?? []), sumOf(bands.channels[1] ?? []), sumOf(bands.channels[2] ?? [])];
}

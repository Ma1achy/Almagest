import type { Bands } from './bands';
import type { V3 } from './sunlight';

// source: cloud/stars-look-3, cloud/compact-look-4
export type Lines = readonly (readonly [um: number, share: number])[];
// source: Balmer lines of thin gas ionised by a hot star (Osterbrock's case B: 2.86, 1, .47).
export const HYDROGEN: Lines = [[.65628, 1], [.48613, .35], [.43405, .164]];
export const HELIUM_II: Lines = [[.46857, 1], [.54115, .08]];
// source: H-alpha with [N II] beside it; the green pair of oxygen.
export const NEBULA_RED: Lines = [[.65628, 1], [.6583, .5], [.48613, .2]], OXYGEN: Lines = [[.50068, 1], [.49589, .335]];
const BROAD = .06;
export function lineShare(bands: Bands, lines: Lines): V3 {
  return [0, 1, 2].map(c => {
    const own = bands.widths?.[c], wide = own != null ? Math.max(own / 2.355, 2e-4) : BROAD, all = bands.channels[c]!.reduce((a, [, w]) => a + Math.abs(w), 0);
    return Math.max(0, bands.channels[c]!.reduce((a, [um, w]) => a + w * lines.reduce((s, [at, k]) => s + k * Math.exp(-.5 * (Math.log(at * (1 + bands.z) / um) / wide) ** 2), 0), 0) / Math.max(all, 1e-30));
  }) as V3;
}

/** Light of single lines in the picture's bands, for gas near stars whose lines are told as shares of the light beside them (cloud/stars-look-3, cloud/compact-look-4). */
import type { Bands } from './frame';
import type { V3 } from '../../core/sunlight';

/** Wavelength, um, and strength over the first. */
export type Lines = readonly (readonly [um: number, share: number])[];
/** Balmer lines of thin gas ionised by a hot star (Osterbrock's case B: 2.86, 1, .47). */
export const HYDROGEN: Lines = [[.65628, 1], [.48613, .35], [.43405, .164]];
export const HELIUM_II: Lines = [[.46857, 1], [.54115, .08]];
/** H-alpha with [N II] beside it; the green pair of oxygen. */
export const NEBULA_RED: Lines = [[.65628, 1], [.6583, .5], [.48613, .2]], OXYGEN: Lines = [[.50068, 1], [.49589, .335]];
const BROAD = .06;
/** What each channel gets of them: 1 for a line of strength 1 in the middle of a channel. A channel without a width of its own is a common broad filter, 14 % wide. */
export function lineShare(bands: Bands, lines: Lines): V3 {
  return [0, 1, 2].map(c => {
    const own = bands.widths?.[c], wide = own != null ? Math.max(own / 2.355, 2e-4) : BROAD, all = bands.channels[c]!.reduce((a, [, w]) => a + Math.abs(w), 0);
    return Math.max(0, bands.channels[c]!.reduce((a, [um, w]) => a + w * lines.reduce((s, [at, k]) => s + k * Math.exp(-.5 * (Math.log(at * (1 + bands.z) / um) / wide) ** 2), 0), 0) / Math.max(all, 1e-30));
  }) as V3;
}

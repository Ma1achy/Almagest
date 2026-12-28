import type { Bands } from '../../../core/physics/light/emission/bands';
import { radiance } from '../../../core/physics/light/planck';

export const SAND_UM = 100;
const EYE = 0;
// source: Which band sees which line: rows are the three channels, columns hydrogen, [S II], [O III]. By the first band, as in light.py.
export const LINES = [[[1, 1, .10], [.035, .09, 1], [.16, .02, .62]], [[.10, .5, 0], [0, 1.2, 0], [.4, .3, 0]], [[0, .0004, 0], [.001, .003, 0], [0, .0004, 0]]] as const;
export const WIND = [[2.2e-16, 1.6e-17, 4e-17], [6e-14, 1.5e-14, 5e-15], [0, 2e-12, 1e-12]] as const;
export const bandOf = (um: number) => um < 1 ? EYE : um < 5 ? 1 : 2;
/** One wavelength for each channel, at the source: the mean of the channel's. The old code took one each. */
export const waves = (bands: Bands): number[] => bands.channels.map(c => { const w = c.reduce((a, [, x]) => a + x, 0); return Number(((w ? c.reduce((a, [um, x]) => a + um * x, 0) / w : .55) / (1 + bands.z)).toPrecision(5)); });
// source: Light of the old unit, a body of 5772 K, in each channel, nMgy a steradian.
export const white = (bands: Bands): number[] => bands.channels.map(c => c.reduce((a, [um, w]) => a + w * radiance(5772, um, bands.z), 0));

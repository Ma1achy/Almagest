import { exp } from '../../../../core/math/det';
import type { UnitInterval } from '../../../../core/units';
import type { Air } from '../air';
import { ROCK_DUST_THROWS } from '../rock-dust';

type Grains = Air['dust'];
// source: Hansen & Travis (1974), the effective radius and variance of a log-normal spread of volumes
const mode = (volumeUm: number, wide: number, index: number, absorbs: number) => ({ radiusUm: volumeUm * exp(-wide * wide / 2), variance: exp(wide * wide) - 1, index, absorbs: [[0.3, absorbs], [3, absorbs]] as const });
// source: Dubovik et al. (2002), J. Atmos. Sci. 59, 590, table 1, the fine and the coarse grains over Greenbelt, a clean land with towns, and over Lanai in the open ocean
const MODES = {
  land: [mode(0.14, 0.38, 1.40, 0.003), mode(3.1, 0.75, 1.40, 0.003)],
  // source: Hess et al. (1998), clean sea air throws back .997 of what it takes, so the grains of salt swallow next to nothing
  sea: [mode(0.16, 0.48, 1.36, 0.0015), mode(2.7, 0.68, 1.36, 0.0001)],
} as const;
// source: Hess et al. (1998), OPAC, Bull. Amer. Meteor. Soc. 79, 831, table 3: an optical depth of .151 in the mean over land and .096 over the clean sea. The share of the fine grains in it at .55 um is OURS, set so that the depth falls with wavelength as their table has it
const OVER = { land: { depth: 0.151 / 0.096, fine: 0.55 }, sea: { depth: 1, fine: 0.08 } } as const;

// source: Hess et al. (1998), tables 4 and 5, over deserts: a depth of .286 at .55 um, falling by e in 2 km up to 6 km
const DESERT = { depth: 0.286, fallsM: 2000, topM: 6000 } as const;
// source: Dubovik et al. (2002), table 1, the two kinds of grains over Solar Village in Arabia; the share of the fine ones is worked out from their volumes at that depth
const SAND = { fine: 0.45, absorbs: [[0.44, 0.0029], [0.67, 0.0013], [0.87, 0.001], [3, 0.001]] } as const;
const SAND_MODES = [{ ...mode(0.12, 0.40, 1.56, 0), absorbs: SAND.absorbs }, { ...mode(2.32, 0.60, 1.56, 0), absorbs: SAND.absorbs, throws: ROCK_DUST_THROWS }] as const;
export const desertDust = (dry: UnitInterval): { readonly grains: readonly Grains[]; readonly at: (heightM: number) => number } => {
  const [small, large] = SAND_MODES, all = DESERT.depth * dry;
  return { grains: all > 0 ? [{ ...small, depth: all * SAND.fine }, { ...large, depth: all * (1 - SAND.fine) }] : [], at: h => h < DESERT.topM ? exp(-h / DESERT.fallsM) : 0 };
};

export const hazeOver = (depth: number, inland: UnitInterval, dry: UnitInterval = 0): Grains[] => ([['land', Math.max(0, inland - dry)], ['sea', 1 - inland]] as const).flatMap(([place, share]) => {
  const { depth: thick, fine } = OVER[place], [small, large] = MODES[place], all = depth * thick * share;
  return all > 0 ? [{ ...small, depth: all * fine }, { ...large, depth: all * (1 - fine) }] : [];
});

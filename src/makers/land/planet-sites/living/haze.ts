import { exp } from '../../../../core/math/det';
import type { UnitInterval } from '../../../../core/units';
import type { Air } from '../air';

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

export const hazeOver = (depth: number, inland: UnitInterval): Grains[] => ([['land', inland], ['sea', 1 - inland]] as const).flatMap(([place, share]) => {
  const { depth: thick, fine } = OVER[place], [small, large] = MODES[place], all = depth * thick * share;
  return all > 0 ? [{ ...small, depth: all * fine }, { ...large, depth: all * (1 - fine) }] : [];
});

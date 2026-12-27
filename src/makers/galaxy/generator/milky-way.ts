// source: commit f69cebb74
import type { ProceduralGalaxyParams } from '../types';
import { MILKY_WAY } from '../catalogue/milky-way';

export const ACCEPTED_MILKY_WAY: Partial<ProceduralGalaxyParams> = {
  bulge: 1.55e10 / MILKY_WAY.stellarMassMsun, pitchDeg: (MILKY_WAY.pitchDeg - .2 * 23.374) / .8,
  warpStrength: 0, barWidth: undefined, barFraction: undefined,
};

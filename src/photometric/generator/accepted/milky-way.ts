/** The Milky Way as the accepted pictures had it (f69cebb74), where today's record differs: the inner bar counted with the bulge, no warp,
 * a slim bar, and the pitch asked for by the rotation curve of that time. */
import type { ProceduralGalaxyParams } from '../../types';
import { MILKY_WAY } from '../../milky-way';

export const ACCEPTED_MILKY_WAY: Partial<ProceduralGalaxyParams> = {
  bulge: 1.55e10 / MILKY_WAY.stellarMassMsun, pitchDeg: (MILKY_WAY.pitchDeg - .2 * 23.374) / .8,
  barWidth: undefined, barFraction: undefined, warpStrength: 0, warpAngleDeg: undefined,
};

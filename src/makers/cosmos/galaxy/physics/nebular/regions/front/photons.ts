import * as det from '../../../../../../../core/math/det';
import { smoothstep01 as smooth } from '../../../../../../../core/math/smooth';

// source: ESTIMATE, cluster assembly time (Myr)
export const T_ASSEMBLE = 0.3;
// source: Scoville+2001 (3 Myr flat, 1 Myr e-fold)
const T_FLAT = 3, T_FADE = 1;
/** Photons/s per Msun/yr of steady star formation (Kennicutt & Evans 2012), as ABSORBED_PER_SFR uses. */
export const Q_PER_SFR = 1.36e53;
export const Q_PER_MSUN = Q_PER_SFR / ((T_FLAT + T_FADE - T_ASSEMBLE / 2) * 1e6);

export function clusterQ(massMsun: number, ageMyr: number) {
  if (ageMyr <= 0) return 0;
  return massMsun * Q_PER_MSUN * smooth(0, T_ASSEMBLE, ageMyr) * det.exp(-Math.max(0, ageMyr - T_FLAT) / T_FADE);
}

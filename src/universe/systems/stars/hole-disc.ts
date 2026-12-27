import * as det from '../../det';
import { DISCS, gravityRadius, type DiscState } from './hole';
import { SUN_KG } from '../record';
export { SHADOW_RG } from './hole';

/** Lengths in GM/c^2. The inner edge is not stored: it follows from the spin. */
export interface HoleDisc { massSun: number; spin: number; eddington: number; outerRg: number; depth: number; height: number; stress: number; cells: number; smallest: number; calm: number; torn: number; seed: number; state: DiscState }
export const gravityM = (massSun: number) => gravityRadius(massSun * SUN_KG);
/** The thin glowing disc of long wound threads (cloud/disc-volume-4). Depth, height and lumps are chosen, not yet a law of the feeding rate. */
export const thinDisc = (massSun: number, eddington: number, outerRg: number, seed: number): HoleDisc =>
  ({ massSun, spin: 0, eddington, outerRg, depth: 0.4, height: 0.035, stress: 0.02, cells: 18, smallest: 0, calm: 1.75, torn: 1.55, seed, state: 'thin' });
/** One of the study's three discs round a hole of this mass, fed at this rate (cloud/disc-volume-4, shots.py STATES; the rest of each stands in kinds/black-hole/core/src/model.rs). */
export const discOf = (state: DiscState, massSun: number, eddington: number, seed: number): HoleDisc => {
  const thin = thinDisc(massSun, eddington, DISCS[state].outerRg, seed);
  if (state === 'opaque') return { ...thin, depth: 1500, height: 0.03, stress: 0.008, cells: 14, calm: 0.2, torn: 1.4, state };
  if (state === 'thick') return { ...thin, depth: 300, height: 0.2, stress: 0.008, cells: 14, calm: 0.3, torn: 0.7, state };
  if (state === 'torn') return { ...thin, depth: 700, height: .2, stress: .008, cells: 6, calm: .12, torn: 1.1, state };
  if (state === 'hot') return { ...thin, depth: 1500, height: .095 * det.pow(10, .3), stress: .008, cells: 10, calm: .12, torn: 1.05, state };
  return thin;
};

// source: commit f69cebb74
import type { ProceduralGalaxyParams } from '../types';
import { discAge as nowAge, MASS_NORMALIZATION as NOW, stellarML as nowML } from '../physics/stars/mass-to-light';

// source: diet Salpeter, 0.70 of table (f69cebb74)
export const SCALE = .70, stellarML = (age: number, z: number) => nowML(age, z) * SCALE / NOW;
export const discAge = (ml: number, z: number) => nowAge(ml * NOW / SCALE, z);
const solarML = (age: number) => stellarML(age, 0);

const old = () => solarML(10), disc = () => stellarML(9.76, 0), young = () => solarML(8.1);

/** r light (L_sun) of one solar mass of its stars. */
export const acceptedLightPerMass = (p: ProceduralGalaxyParams) => { const q = { ...p, intrinsicLum1e6LsunR: 1e4 }; return 1e10 / acceptedBudget(q).stellarMass; };
export function acceptedBudget(p: ProceduralGalaxyParams) {
  const tOld = old(), tDisc = disc(), tYoung = young();
  const bulgeFraction = Math.max(0, Math.min(1, p.bulge));
  const activity = Math.max(0, Math.min(1, p.knots * (p.gasFraction == null ? 1 : .6 + p.gasFraction)));
  const reference = .025 * activity;
  const recent = reference / (reference + (1 - reference) * tDisc / solarML(9.5));
  const spheroid = Math.max(0, Math.min(1, (bulgeFraction - .6) / .26));
  const oldML = tDisc + (tOld - tDisc) * spheroid * spheroid * (3 - 2 * spheroid);
  const discLight = (1 - recent) / oldML + recent / tYoung;
  const lightPerMass = bulgeFraction / tOld + (1 - bulgeFraction) * discLight;
  const stellarMass = Math.max(1, p.intrinsicLum1e6LsunR * 1e6 / lightPerMass);
  const bulgeLight = bulgeFraction / tOld / lightPerMass;
  const recentLight = (1 - bulgeFraction) * recent / tYoung / lightPerMass;
  return { stellarMass, bulgeFraction, bulgeLight, recentLight, activity, discML: 1 / discLight };
}

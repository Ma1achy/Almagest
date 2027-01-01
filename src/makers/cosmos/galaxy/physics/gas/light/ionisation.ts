import * as det from '../../../../../../core/math/det';
import { parsecCm, solarMassG } from '../../../../../../core/physics/constants';
import { attenuationKLambda, haPerMillionLsunR } from '../../../spectrum/emission/stellar-spectra';
import { alphaB, caseBPerPhoton, lineRestUm } from '../../../../../../core/physics/light/gas/recombination';
import type { ObRootDonor } from '../../../subsystems/stars/star-clusters';
import { smoothstep01 } from '../../../subsystems/galaxy-field';
import { birthSite } from '../structure/births';
import type { AnalyticDiscGas } from '../field';

// source: Case B, low-density hydrogen at 10⁴ K.
// Storey & Hummer (1995) at 10^4 K and 100 cm^-3.
export const ALPHA_B = alphaB(1e4, 100);
export const PC_CM = parsecCm;
/** Ionising photons per second and M_sun/yr (Kennicutt & Evans 2012, Table 1). */
export const IONISING_PER_SFR = 1.36e53;
// source: ESTIMATE, matches leaks.ts mean (.67)
export const ABSORBED_SHARE = .65;
export const ABSORBED_PER_SFR = ABSORBED_SHARE * IONISING_PER_SFR;

export function stromgrenPc(q: number, ne: number) {
  return det.cbrt(3 * q / (4 * Math.PI * ALPHA_B * ne * ne)) / PC_CM;
}

function carriedBirth(field: AnalyticDiscGas, donor: ObRootDonor, ageMyr: number) {
  // source: Kennicutt+1989 (M^-2 slope)
  const weight = donor.birthMsun * smoothstep01(1, 3, ageMyr) * det.exp(-Math.max(0, ageMyr - 3) / 2.4);
  const birth = birthSite(field, donor.id.candidateIndex, field.frame.params.seed >>> 0);
  const dx = donor.movedHr[0] * field.kpcPerUnit;
  const dy = donor.movedHr[1] * field.kpcPerUnit;
  return { weight, birth, dx, dy };
}

export function ionisingSite(field: AnalyticDiscGas, donor: ObRootDonor, locate = carriedBirth) {
  const [x, y, z] = donor.positionHr;
  const ageMyr = det.pow10((donor.logAgeYr - 6));
  const phi = det.atan2(y, x);
  const column = field.sigma('H2', det.hypot(x, y) * field.kpcPerUnit, phi);
  const density = (3.5 + 1.8 * Math.sqrt(column)) / (1 + .15 * ageMyr);
  const { weight, birth, dx, dy } = locate(field, donor, ageMyr);
  const covering = det.exp(-.5 * (dx * dx + dy * dy) / ((.21 * .21)));
  const intercepted = .08 + (.68 + 10 * det.whole(birth.ridge, 2)) * covering;
  return { x, y, z, ageMyr, weight: weight * intercepted, density, logZ: donor.logZSolar,
    id: donor.id.candidateIndex,
    tangent: phi + field.frame.winding * (Math.PI / 2 - det.atan(field.frame.tanPitch)) };
}

// source: Storey & Hummer Case B emissivities for each hydrogen line.
export function recombination(q: number, ne: number, tauV = 0, teK = 1e4) {
  const at = (line: 'Ha' | 'Hb') =>
    caseBPerPhoton(line, teK, ne) * q * det.exp(-attenuationKLambda(lineRestUm(line)) * tauV);
  return { ha: at('Ha'), hb: at('Hb'), hydrogen: q / (ALPHA_B * ne) * (1.67356e-24 / solarMassG) };
}

// source: Case B Hα energy per photon at 10⁴ K and 100 cm⁻³.
export const HA_PER_PHOTON = caseBPerPhoton('Ha');

export const impliedPhotons = (field: AnalyticDiscGas, activity: number) => IONISING_PER_SFR * field.tables.mH2 / field.tables.depletion * activity;

// Kennicutt & Evans 2012, Table 1, for a steadily forming population.
// source: ESTIMATE, unresolved H absorption fraction
export function absorbedRate(field: AnalyticDiscGas, activity: number) {
  return ABSORBED_PER_SFR * field.tables.mH2 / field.tables.depletion * activity;
}

export function nebularFraction(q: number, light: number, age: number, logZ: number) {
  const capacity = light * haPerMillionLsunR(age, logZ);
  return capacity > 0 ? Math.min(1, HA_PER_PHOTON * q / capacity) : 0;
}

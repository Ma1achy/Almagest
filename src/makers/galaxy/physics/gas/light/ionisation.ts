import { attenuationKLambda, haPerMillionLsunR } from '../../../spectrum/stellar-spectra';
import { alphaB, caseBPerPhoton, lineRestUm } from './lines';
import type { ObRootDonor } from '../../../subsystems/stars/star-clusters';
import { smoothstep01 } from '../../../subsystems/galaxy-field';
import { molecularSite } from '../clouds';
import type { AnalyticDiscGas } from '../field';

// Case B, low-density hydrogen, Te ~ 10^4 K. Q in photons/s, ne in cm^-3.
// Storey & Hummer (1995) at 10^4 K and 100 cm^-3.
export const ALPHA_B = alphaB(1e4, 100);
export const PC_CM = 3.085677581e18;
/** Ionising photons per second and M_sun/yr (Kennicutt & Evans 2012, Table 1). */
export const IONISING_PER_SFR = 1.36e53;
// source: ESTIMATE, matches leaks.ts mean (.67)
export const ABSORBED_SHARE = .65;
export const ABSORBED_PER_SFR = ABSORBED_SHARE * IONISING_PER_SFR;

export function stromgrenPc(q: number, ne: number) {
  return Math.cbrt(3 * q / (4 * Math.PI * ALPHA_B * ne * ne)) / PC_CM;
}

export function ionisingSite(field: AnalyticDiscGas, donor: ObRootDonor) {
  const [x, y, z] = donor.positionHr;
  const ageMyr = 10 ** (donor.logAgeYr - 6);
  const phi = Math.atan2(y, x);
  const column = field.sigma('H2', Math.hypot(x, y) * field.kpcPerUnit, phi);
  const density = (3.5 + 1.8 * Math.sqrt(column)) / (1 + .15 * ageMyr);
  // source: Kennicutt+1989 (M^-2 slope)
  const weight = donor.birthMsun * smoothstep01(1, 3, ageMyr) * Math.exp(-Math.max(0, ageMyr - 3) / 2.4);
  const birth = molecularSite(field, donor.id.candidateIndex, field.frame.params.seed >>> 0);
  const dx = donor.movedHr[0] * field.kpcPerUnit;
  const dy = donor.movedHr[1] * field.kpcPerUnit;
  const covering = Math.exp(-.5 * (dx * dx + dy * dy) / (.21 ** 2));
  const intercepted = .08 + (.68 + 10 * birth.ridge ** 2) * covering;
  return { x, y, z, ageMyr, weight: weight * intercepted, density, logZ: donor.logZSolar,
    id: donor.id.candidateIndex,
    tangent: phi + field.frame.winding * (Math.PI / 2 - Math.atan(field.frame.tanPitch)) };
}

// Case-B luminosities in erg/s and hydrogen mass in solar units, each
// line from its own Storey & Hummer emissivity. The screen is supplied by
// the same foreground grains as the stars, with k at each line's wavelength
// from the curve the renderer's tables use.
export function recombination(q: number, ne: number, tauV = 0, teK = 1e4) {
  const at = (line: 'Ha' | 'Hb') =>
    caseBPerPhoton(line, teK, ne) * q * Math.exp(-attenuationKLambda(lineRestUm(line)) * tauV);
  return { ha: at('Ha'), hb: at('Hb'), hydrogen: q / (ALPHA_B * ne) * (1.67356e-24 / 1.98847e33) };
}

/** Hα per absorbed ionising photon at 10^4 K and 100 cm^-3, erg. */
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

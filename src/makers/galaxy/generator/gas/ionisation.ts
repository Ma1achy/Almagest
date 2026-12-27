/** As in f69cebb74, for the accepted look (makers/galaxy/generator/index.ts). */
import { attenuationKLambda, haPerMillionLsunR } from '../../spectrum/stellar-spectra';
import { alphaB, caseBPerPhoton, lineRestUm } from '../../physics/gas/light/lines';
import type { ObRootDonor } from '../star-clusters';
import { molecularSite } from './clouds';
import type { AnalyticDiscGas } from '../../physics/gas/field';

// Case B, low-density hydrogen, Te ~ 10^4 K. Q in photons/s, ne in cm^-3.
// Storey & Hummer (1995) at 10^4 K and 100 cm^-3.
export const ALPHA_B = alphaB(1e4, 100);
export const PC_CM = 3.085677581e18;
export const ABSORBED_PER_SFR = .65 * 1.36e53;

export function stromgrenPc(q: number, ne: number) {
  return Math.cbrt(3 * q / (4 * Math.PI * ALPHA_B * ne * ne)) / PC_CM;
}

// The donor's SSP age already includes its 1 Myr lower bound. Use
// its r-light as the population weight, with a declining ionising yield
// after the first O-star deaths. The reservoir sets the total rate.
export function ionisingSite(field: AnalyticDiscGas, donor: ObRootDonor) {
  const [x, y, z] = donor.positionHr;
  const ageMyr = 10 ** (donor.logAgeYr - 6);
  const phi = Math.atan2(y, x);
  const column = field.sigma('H2', Math.hypot(x, y) * field.kpcPerUnit, phi);
  const density = (3.5 + 1.8 * Math.sqrt(column)) / (1 + .15 * ageMyr);
  // In a porous, density-bounded complex the change in intercepted
  // flux tracks illuminated area. Allow a declining covering
  // fraction at high luminosity as winds open escape channels. The
  // effective area then grows as L^0.5. Use a longer survival time
  // for successive generations along the advancing front.
  const weight = Math.sqrt(donor.luminosity1e6LsunR) * Math.exp(-Math.max(0, ageMyr - 3) / 2.4);
  // Confined birth clouds intercept more of the ionising flux.
  // Use the natal compression, retaining the donor's drift and the
  // integrated photon budget when normalising over all associations.
  const birth = molecularSite(field, donor.id.candidateIndex, field.frame.params.seed >>> 0);
  // A drifting cluster illuminates less of the natal complex.
  // Model its projected covering with a 210 pc Gaussian and retain
  // a diffuse floor even after the association has left the cloud.
  const dx = x * field.kpcPerUnit - birth.r * Math.cos(birth.phi);
  const dy = y * field.kpcPerUnit - birth.r * Math.sin(birth.phi);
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

// Kennicutt & Evans 2012, Table 1, for a steadily forming population.
// The fraction absorbed by H (vs dust and escape) is an unresolved prior.
// A site is a luminosity-weighted sample of a population of regions. Its
// local Q sets the physical radius, multiplicity sets the total luminosity.
export function absorbedRate(field: AnalyticDiscGas, activity: number) {
  return ABSORBED_PER_SFR * field.tables.mH2 / field.tables.depletion * activity;
}

// Normalise against the actual line integral of the template. Treat
// the unresolved blend as H-alpha and never exceed the SSP capacity.
export function nebularFraction(q: number, light: number, age: number, logZ: number) {
  const capacity = light * haPerMillionLsunR(age, logZ);
  return capacity > 0 ? Math.min(1, HA_PER_PHOTON * q / capacity) : 0;
}

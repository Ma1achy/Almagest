import { bolometricUvNirPerLr } from '../../spectra';
import { params as p } from '../data/params';
import type { ObRootDonor } from '../../subsystems/star-clusters';
import { molecularSite } from './clouds';
import type { AnalyticDiscGas } from './gas-field';

// Case B, low-density hydrogen, Te ~ 10^4 K. Q in photons/s, ne in cm^-3.
export function stromgrenPc(q: number, ne: number) {
  return Math.cbrt(3 * q / (4 * Math.PI * 2.59e-13 * ne * ne)) / 3.085677581e18;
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
  // flux tracks illuminated area. Use L^(2/3) as its proxy at fixed
  // volume emissivity, before the age-dependent survival factor.
  const weight = Math.cbrt(donor.luminosity1e6LsunR ** 2) * Math.exp(-Math.max(0, ageMyr - 3) / 1.25);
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
  const intercepted = .15 + (.85 + 6 * birth.ridge ** 2) * covering;
  return { x, y, z, ageMyr, weight: weight * intercepted, density, logZ: donor.logZSolar,
    id: donor.id.candidateIndex,
    tangent: phi + field.frame.winding * (Math.PI / 2 - Math.atan(field.frame.tanPitch)) };
}

// Case-B luminosities in erg/s and hydrogen mass in solar units.
// The screen is supplied by the same foreground grains as the stars.
export function recombination(q: number, ne: number, tauV = 0) {
  const ha = 1.37e-12 * q;
  return { ha: ha * Math.exp(-.818 * tauV), hb: ha / 2.86 * Math.exp(-1.164 * tauV),
    hydrogen: q / (2.59e-13 * ne) * (1.67356e-24 / 1.98847e33) };
}

// Kennicutt & Evans 2012, Table 1, for a steadily forming population.
// The fraction absorbed by H (vs dust and escape) is an unresolved prior.
// A site is a luminosity-weighted sample of a population of regions. Its
// local Q sets the physical radius, multiplicity sets the total luminosity.
export function absorbedRate(field: AnalyticDiscGas, activity: number) {
  return .65 * 1.36e53 * field.tables.mH2 / p.depletion * activity;
}

// The packed ABI scales an age/metallicity-dependent FSPS nebular delta.
// Approximate its ionising supply by the excess bolometric energy over
// the continuum per 18 eV photon. Do not amplify a template above unity.
export function nebularFraction(q: number, light: number, age: number, logZ: number) {
  const excess = bolometricUvNirPerLr(age, logZ, 1) - bolometricUvNirPerLr(age, logZ, 0);
  const capacity = light * Math.max(0, excess) * 3.828e39 / (18 * 1.602176634e-12);
  return capacity ? Math.min(1, q / capacity) : 0;
}

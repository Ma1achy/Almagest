import { bolometricUvNirPerLr } from '../../spectra';
import { params as p } from '../data/params';
import { molecularSite, random } from './clouds';
import type { AnalyticDiscGas } from './gas-field';
import { oh12 } from './metallicity';
import { evalDiscWarpZ } from '../../subsystems/galaxy-field';

// Case B, low-density hydrogen, Te ~ 10^4 K. Q in photons/s, ne in cm^-3.
export function stromgrenPc(q: number, ne: number) {
  return Math.cbrt(3 * q / (4 * Math.PI * 2.59e-13 * ne * ne)) / 3.085677581e18;
}

export interface YoungSite {
  x: number; y: number; z: number; tangent: number;
  ageMyr: number; q: number; density: number; logZ: number;
}

// Temporary structure adapter. Each parent is the same mass rank as a
// resolved molecular cloud. Replace this function with the young-star
// catalogue when the structure half exposes physical ages and Q(H).
export function youngSite(field: AnalyticDiscGas, id: number): YoungSite {
  const ctx = field.frame, seed = ctx.params.seed;
  const { r, phi } = molecularSite(field, id, seed);
  const radius = r / field.kpcPerUnit;
  const column = field.sigma('H2', r, phi);
  const ageMyr = 1 + 5 * random(seed, id, 10);
  const logZ = oh12(field.tables.profiles, r) - 8.69;
  // Truncated cluster mass function dN/dM ~ M^-2. The molecular
  // reservoir limits conversion and O-star deaths reduce Q after 3 Myr.
  const cluster = 900 / (.004 + random(seed, id, 11));
  const fuel = column / (column + 5);
  const q = 5e46 * cluster * fuel * Math.exp(-Math.max(0, ageMyr - 3) / 1.25);
  // Effective rms density in the cleared volume, not the much
  // higher density inside unresolved neutral cores.
  const density = (1.25 + .8 * Math.sqrt(column)) / (1 + .15 * ageMyr);
  return { x: radius * Math.cos(phi), y: radius * Math.sin(phi),
    z: evalDiscWarpZ(ctx, radius, phi), ageMyr, q, density, logZ,
    tangent: phi + Math.PI / 2 - ctx.winding * Math.atan(ctx.tanPitch) };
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

/** Mass to light of single-age stars from the spectral table, and the age that gives a mass to light. */
import sed from '../../../../generated/default_sed_v2.json';

// The tabulation is on a heavy mass scale (5.57 at solar Z, 10 Gyr,
// vs 5.27 for Salpeter E-MILES). The rates and masses the scenes are given are
// on Kroupa's, .62 of Salpeter's (Madau & Dickinson 2014 use .61 for mass, .63
// for rates), remnants included: 3.27 here.
export const MASS_NORMALIZATION = .59;
const massGrid = sed.grids.mass_to_light_r_solar.map(row => row.map(ml => ml * MASS_NORMALIZATION));

export function solarML(logAge: number): number {
  const g = sed.grids;
  return massGrid[g.log10_z_solar.indexOf(0)]![g.log10_age_yr.indexOf(logAge)]!;
}

// Same bilinear interpolation as the SED integrator. Its r-band M/L
// sequence is monotone from 10 Myr onwards, permitting an exact inverse
// for the phase-mixed disc population.
const grid = sed.grids;
function atZ(i: number, z: number) {
  const j = z < -1 ? 0 : z < -.5 ? 1 : z < 0 ? 2 : 3;
  const t = Math.max(0, Math.min(1, (z - grid.log10_z_solar[j]!) * (j === 3 ? 4 : 2)));
  const tab = massGrid;
  return tab[j]![i]! * (1 - t) + tab[j+1]![i]! * t;
}
export function stellarML(age: number, z: number) {
  const ages = grid.log10_age_yr;
  let i = ages.length - 2;
  while (i > 0 && ages[i]! > age) i--;
  const t = Math.max(0, Math.min(1, (age - ages[i]!) / (ages[i+1]! - ages[i]!)));
  return atZ(i,z) * (1 - t) + atZ(i+1,z) * t;
}
export function discAge(ml: number, z: number) {
  const ages = grid.log10_age_yr;
  let i = ages.length - 2;
  let hi = atZ(i + 1,z), lo = atZ(i,z);
  while (i > 6 && lo > ml) {
    hi = lo;
    lo = atZ(--i,z);
  }
  return ages[i]! + (ages[i+1]! - ages[i]!) * Math.max(0, Math.min(1, (ml - lo)/(hi - lo)));
}

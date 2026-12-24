import { params as p } from '../data/params';
import { interpolate } from './masses';
import { alphaFePrior, relativeDustToGas } from '../abundances';
import type { GasProfiles } from './profiles';

export const TAU_PER_SIGMA = p.tauPerSigma;
export const KAPPA_D = TAU_PER_SIGMA / p.dgSolar;

// Median g-band fibre coverage 34.2% (Kewley & Ellison §7).
// Integrate the gradient with the exponential light weight x exp(-x).
function fibreMeanRadius() {
  let x = 1;
  for (let i = 0; i < 8; i++) x -= (1 - (1 + x) * Math.exp(-x) - .342) / (x * Math.exp(-x));
  return (2 - (2 + 2*x + x*x) * Math.exp(-x)) / (.342 * p.reOverRd);
}
const fibreRe = fibreMeanRadius();

/**
 * Oxygen of the gas in H II regions, 12 + log(O/H), on the scale of measured electron temperatures: for the lines and for
 * the young stars. The photoionisation grid's solar gas has 8.71 of it (Byler+2017, table 1). Level: from the mass, the
 * median of 153,452 galaxies seen through fibres (Curti+2020); Andrews & Martini 2013, direct, agree to .05 dex from
 * 10^9 Msun up and lie .1 lower at 10^8. The dependence on star formation is left out: ours is below that sample's in small galaxies. Fall per
 * effective radius: Mingozzi+2020, level inside half of one above 10^10.25 Msun, as there and in Belfiore+2017.
 */
export function gasOxygen(g: GasProfiles, r: number) {
  const o = g.masses.metallicity, end = Math.min(1.2 * g.r25, r);
  if (o) return o.centre + o.slopePerKpc * end;
  const logM = Math.log10(g.masses.stars), re = end / (p.reOverRd * g.rd), [top, turn, slope, bend] = p.oxygenOfMass as [number, number, number, number];
  return top - slope / bend * Math.log10(1 + 10 ** (bend * (turn - logM))) +
    interpolate(p.oxygenGradient, logM) * ((logM > 10.25 ? Math.max(0.5, re) : re) - fibreRe);
}

/**
 * The same oxygen as the dust law reads it. Remy-Ruyer et al. (2014) fitted dust to gas against oxygen by the method of
 * Pilyugin & Thuan (2005), whose level is up to .4 dex lower for the same galaxies: the method differs, not the gas. The
 * two medians against mass of SDSS galaxies (Curti+2020; Kewley & Ellison 2008, table 2) give the change of scale [D].
 * It holds for the mean only: Kewley & Ellison found no safe one for single spectra.
 */
export function onDustScale(oh: number) {
  const [top, turn, slope, bend] = p.oxygenOfMass as [number, number, number, number];
  const logM = turn - Math.log10(Math.max(1e-9, 10 ** (Math.max(0, top - oh) * bend / slope) - 1)) / bend;
  // Their cubic is level from 10^11 on; none of it is read below 10^9.
  const m = Math.max(9, Math.min(11, logM));
  return 41.9463 + m * (-10.3253 + m * (1.04371 - .0347747 * m)) + Math.min(0, logM - 9) * (0.5 / 1.5);
}

/** 12 + log(O/H) for the dust laws. A measured profile stands as it is: the enriched dust law is anchored on the Milky Way's (neutralOH). */
export const oh12 = (g: GasProfiles, r: number) => g.masses.metallicity ? gasOxygen(g, r) : onDustScale(gasOxygen(g, r));

// The dust is the solid phase of the shared composition (physics/abundances.ts):
// Jenkins depletion of the local elements in median diffuse gas, with slower
// grain growth below the Rémy-Ruyer break. Normalised to their solar G/D.
// alpha/Fe is the prior until the chemistry module supplies it (POPULATIONS P1).
export function dustToGas(x: number, dust = p.dustRef) {
  const scale = Math.min(p.dgLimit, Math.max(0, dust / p.dustRef));
  return scale * 10 ** -p.logGD * relativeDustToGas(x, alphaFePrior(x));
}

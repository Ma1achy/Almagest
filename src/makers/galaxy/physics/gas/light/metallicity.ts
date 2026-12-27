import { params as p } from '../../data/params';
import { interpolate } from '../masses';
import { alphaFePrior, relativeDustToGas } from '../../abundances';
import type { GasProfiles } from '../profiles';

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

export function oh12(g: GasProfiles, r: number) {
  // A measured gas-phase profile (direct-method H II regions, the scale
  // the Pilyugin & Thuan 2005 calibration reproduces to ~0.1 dex, Kewley &
  // Ellison 2008 sec. A) replaces the mass-metallicity prior.
  const o = g.masses.metallicity;
  if (o) return o.centre + o.slopePerKpc * Math.min(1.2 * g.r25, r);
  const logM = Math.log10(g.masses.stars);
  // Match the Pilyugin & Thuan calibration used for the G/D fit.
  // Kewley & Ellison 2008 Table 2. Avoid extrapolating
  // the SDSS cubic into the dwarf regime.
  const m = Math.max(9, Math.min(11.5, logM));
  const atFibre = 41.9463 + m * (-10.3253 + m * (1.04371 - .0347747 * m));
  // Extrapolate the fitted gradient into the optical transition zone.
  // The flattening radius is a soft model choice.
  return atFibre + Math.min(0, logM - 9) * (0.5 / 1.5) +
    interpolate(p.gradient, logM) * (Math.min(1.2 * g.r25, r) / (p.reOverRd * g.rd) - fibreRe);
}

// The dust is the solid phase of the shared composition (makers/galaxy/physics/abundances.ts):
// Jenkins depletion of the local elements in median diffuse gas, with slower
// grain growth below the Rémy-Ruyer break. Normalised to their solar G/D.
// alpha/Fe is the prior until the chemistry module supplies it (POPULATIONS P1).
export function dustToGas(x: number, dust = p.dustRef, elements?: import('../../../../../universe/elements').Inventory) {
  const scale = Math.min(p.dgLimit, Math.max(0, dust / p.dustRef));
  return scale * 10 ** -p.logGD * relativeDustToGas(x, alphaFePrior(x), 'warm', .3, elements);
}

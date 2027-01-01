import * as det from '../../../../../../core/math/det';
import { params as p } from '../../data/params';
import { interpolate } from '../masses';
import { alphaFePrior, relativeDustToGas } from '../../abundances';
import type { GasProfiles } from '../profiles';

export const TAU_PER_SIGMA = p.tauPerSigma;
export const KAPPA_D = TAU_PER_SIGMA / p.dgSolar;

function fibreMeanRadius() {
  let x = 1;
  for (let i = 0; i < 8; i++) x -= (1 - (1 + x) * det.exp(-x) - .342) / (x * det.exp(-x));
  return (2 - (2 + 2*x + x*x) * det.exp(-x)) / (.342 * p.reOverRd);
}
const fibreRe = fibreMeanRadius();

export function oh12(g: GasProfiles, r: number) {
  // A measured gas-phase profile (direct-method H II regions, the scale
  // the Pilyugin & Thuan 2005 calibration reproduces to ~0.1 dex, Kewley &
  // Ellison 2008 sec. A) replaces the mass-metallicity prior.
  const o = g.masses.metallicity;
  if (o) return o.centre + o.slopePerKpc * Math.min(1.2 * g.r25, r);
  const logM = det.log10(g.masses.stars);
  // source: Pilyugin & Thuan calibration
  // Kewley & Ellison 2008 Table 2. Avoid extrapolating
  // the SDSS cubic into the dwarf regime.
  const m = Math.max(9, Math.min(11.5, logM));
  const atFibre = 41.9463 + m * (-10.3253 + m * (1.04371 - .0347747 * m));
  return atFibre + Math.min(0, logM - 9) * (0.5 / 1.5) +
    interpolate(p.gradient, logM) * (Math.min(1.2 * g.r25, r) / (p.reOverRd * g.rd) - fibreRe);
}

// source: Jenkins depletion; Remy-Ruyer break
// source: ESTIMATE, alpha/Fe prior
export function dustToGas(x: number, dust = p.dustRef, elements?: import('../../../../../../universe/elements').Inventory) {
  const scale = Math.min(p.dgLimit, Math.max(0, dust / p.dustRef));
  return scale * det.pow10(-p.logGD) * relativeDustToGas(x, alphaFePrior(x), 'warm', .3, elements);
}

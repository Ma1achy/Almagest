import { params as p } from '../data/params';
import { interpolate } from './masses';
import type { GasProfiles } from './profiles';

export const TAU_PER_SIGMA = p.tauPerSigma;
export const KAPPA_D = TAU_PER_SIGMA / p.dgSolar;

export function oh12(g: GasProfiles, r: number) {
  const logM = Math.log10(g.masses.stars);
  // Match the Pilyugin & Thuan calibration used for the G/D fit.
  // Kewley & Ellison 2008 Table 2. Treat the fibre value as an Re
  // proxy until resolved abundances are available. Avoid extrapolating
  // the SDSS cubic into the dwarf regime.
  const m = Math.max(9, Math.min(11.5, logM));
  const atRe = 41.9463 + m * (-10.3253 + m * (1.04371 - .0347747 * m));
  return atRe + Math.min(0, logM - 9) * (0.5 / 1.5) +
    interpolate(p.gradient, logM) * (Math.min(g.r25, r) / (p.reOverRd * g.rd) - 1);
}

export function dustToGas(x: number, dust = p.dustRef) {
  const scale = Math.min(p.dgLimit, Math.max(0, dust / p.dustRef));
  return scale * 10 ** (x - p.solarOH - p.logGD + Math.min(0, x - p.breakOH) * (p.lowSlope - 1));
}

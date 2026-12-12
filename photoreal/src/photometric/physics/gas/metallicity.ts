import { params as p } from '../data/params';
import { interpolate } from './masses';
import type { GasProfiles } from './profiles';

export const TAU_PER_SIGMA = p.tauPerSigma;
export const KAPPA_D = TAU_PER_SIGMA / p.dgSolar;

export function oh12(g: GasProfiles, r: number) {
  const logM = Math.log10(g.masses.stars);
  return p.solarOH + interpolate(p.mzr, logM) +
    interpolate(p.gradient, logM) * (Math.min(g.r25, r) / (p.reOverRd * g.rd) - 1);
}

export function dustToGas(x: number, dust = p.dustRef) {
  const scale = Math.min(p.dgLimit, Math.max(0, dust / p.dustRef));
  return scale * 10 ** (x - p.solarOH - p.logGD + Math.min(0, x - p.breakOH) * (p.lowSlope - 1));
}

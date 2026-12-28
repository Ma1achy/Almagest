import { firstLightKelvin } from '../cosmology/numbers';
import { broken } from '../../result';
export const C = 2.99792458e10;
export const H = 6.62607015e-27;
export const KB = 1.380649e-16;
export const ME = 9.1093837e-28;
export const MP = 1.67262192e-24;
export const QE = 4.80320471e-10;
export const EV = 1.602176634e-12;
export const MEC2 = ME * C * C;
export const MEC2_EV = MEC2 / EV;
export const ALPHA = 7.2973525693e-3;
export const SIGMA_T = 6.6524587e-25;
export const R_E = 2.8179403e-13;
export const PC = 3.0856775814913673e18;
export const KPC = 1e3 * PC;
export const MSUN = 1.98841e33;
type Grams = number;
export const M_H: Grams = 1.6735328e-24;
// source: engine/volume/dust-ir.ts (tau_V per H, cm^2)
export const TAU_V_PER_H = 4.88e-22;
// source: hydrogen ionisation energy in eV, converted to erg
export const RYDBERG = 13.605693 * EV;
export const T_CMB = firstLightKelvin;

// source: 100 Hz to the frequency of a photon of 1e20 eV
type Hertz = number;
export const NU_MIN: Hertz = 100;
export const NU_MAX: Hertz = 1e20 * EV / H;

export class SpectralDomainError extends RangeError {
  constructor(readonly quantity: string, readonly nu: number, why: string) {
    super(`${quantity}: no physics at ${nu.toExponential(3)} Hz (${why})`);
    this.name = 'SpectralDomainError';
  }
}

export function assertInDomain(nu: number, quantity: string) {
  if (!(nu >= NU_MIN)) broken('below 100 Hz a wave follows the magnetic field and is not light', reason => new SpectralDomainError(quantity, nu, reason));
  if (!(nu <= NU_MAX)) broken('above 1e20 eV no parent particle is measured', reason => new SpectralDomainError(quantity, nu, reason));
}

export type Basis = 'measured' | 'theory' | 'extrapolated';
export interface Sourced { value: number; basis: Basis; source: string }

export const nuOfUm = (um: number) => C / (um * 1e-4);
export const umOfNu = (nu: number) => C / nu * 1e4;
export const nuOfEv = (ev: number) => ev * EV / H;
export const evOfNu = (nu: number) => nu * H / EV;

// source: Planck's law for spectral radiance per unit frequency, in CGS
export function planck(nu: Hertz, T: number) {
  const x = H * nu / (KB * T);
  return x > 700 ? 0 : 2 * H * nu ** 3 / (C * C) / Math.expm1(x);
}
export function thermal(nu: number, T: number, emissivity: number | ((nuSent: number) => number) = 1, g = 1) {
  return (typeof emissivity === 'number' ? emissivity : emissivity(nu / g)) * planck(nu, g * T);
}
export const brightnessK = (nu: number, iNu: number) => iNu * C * C / (2 * KB * nu * nu);

export function integrateLog(f: (x: number) => number, a: number, b: number, n = 200) {
  if (!(b > a)) return 0;
  const h = Math.log(b / a) / n;
  let s = 0;
  for (let i = 0; i <= n; i++) {
    const x = a * Math.exp(i * h);
    s += (i === 0 || i === n ? 0.5 : 1) * f(x) * x;
  }
  return s * h;
}

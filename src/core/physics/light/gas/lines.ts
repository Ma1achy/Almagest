import * as det from '../../../math/det';
import { atomicMassG } from '../../constants';
import { C, EV, H, KB, planck } from '../spectrum/domain';

export const gaussianProfile = (v: number, sigma: number) =>
  det.exp(-0.5 * det.whole((v / sigma), 2)) / (Math.sqrt(2 * Math.PI) * sigma);

export const H21 = { nu: 1.420405751768e9, A: 2.8843e-15 } as const;
const T21 = H * H21.nu / KB;
// source: 21 cm opacity 3 c³ A/(32 π ν³) (h ν/k Ts) φ, with N = 1.823e18 Ts ∫ τ dv in the high-temperature limit.
export function h21OpacityPerColumn(Ts: number, phiPerKms: number) {
  const x = T21 / Ts;
  return 3 * det.whole(C, 3) * H21.A / (8 * Math.PI * det.whole(H21.nu, 3)) * -det.expm1(-x) / (1 + 3 * det.exp(-x)) * phiPerKms * 1e-5;
}

const CO = { B0: 57.635968e9, mu: 0.11011e-18 };
export const coFrequency = (j: number) => 2 * CO.B0 * j;
export const coEinsteinA = (j: number) =>
  64 * det.whole(Math.PI, 4) * det.whole(coFrequency(j), 3) * det.whole(CO.mu, 2) / (3 * H * det.whole(C, 3)) * j / (2 * j + 1);
function coLevel(j: number, T: number) {
  const e = (k: number) => H * CO.B0 * k * (k + 1) / (KB * T);
  let z = 0;
  for (let k = 0; k < 400; k++) { const t = (2 * k + 1) * det.exp(-e(k)); z += t; if (k > 5 && t < 1e-12 * z) break; }
  return (2 * j + 1) * det.exp(-e(j)) / z;
}
export function coOpacityPerColumn(j: number, Tex: number, phiPerKms: number) {
  const nu = coFrequency(j);
  return det.whole(C, 3) / (8 * Math.PI * det.whole(nu, 3)) * coEinsteinA(j) * coLevel(j, Tex) * det.expm1(H * nu / (KB * Tex)) * phiPerKms * 1e-5;
}
/**
 * CO(1-0) of unresolved molecular clouds: N(H2) / W_CO, cm^-2 (K km/s)^-1.
 * Bolatto, Wolfire & Leroy 2013 recommend 2e20 +- 30 % for the Milky Way
 * disc. It holds only where a beam averages many clouds.
 */
export const X_CO = 2e20;

export const lineExcess = (nu: number, Tex: number, bg: number, tau: number) => (planck(nu, Tex) - bg) * -det.expm1(-tau);

// source: Two photons from direct annihilation or para-positronium, 2 (1 − 3 f_Ps/4), positronium share 0.93–1.
export const annihilationPhotons = (fPs = 0.97) => 2 * (1 - 0.75 * fPs);
export const E511 = 510998.95 * EV;
export const AL26 = { erg: 1.80863e6 * EV, perDecay: 0.997, meanLifeS: 1.034e6 * 3.15576e7, massG: 26 * atomicMassG } as const;

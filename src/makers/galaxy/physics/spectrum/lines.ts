import { C, EV, H, KB, planck } from '../../../../core/light/spectrum-domain';

// Radio lines with their own opacity: 21 cm and the CO ladder, plus the
// nuclear and annihilation lines of the gamma-ray sky. Each absorption
// coefficient is tied to its emission by the excitation temperature, so
// self-absorption (cold gas in front of warm) needs no extra rule.

/** Line profile at offset v (km/s) for dispersion sigma, per km/s. */
export const gaussianProfile = (v: number, sigma: number) =>
  Math.exp(-0.5 * (v / sigma) ** 2) / (Math.sqrt(2 * Math.PI) * sigma);

// ---------------------------------------------------------------- 21 cm
export const H21 = { nu: 1.420405751768e9, A: 2.8843e-15 } as const;
const T21 = H * H21.nu / KB;
/**
 * Optical depth per N_HI (cm^-2) at spin temperature Ts for a profile value
 * phi (per km/s): 3 c^3 A / (32 pi nu^3) (h nu / k Ts) phi, exact in Ts.
 * The familiar form is N = 1.823e18 Ts int tau dv.
 */
export function h21OpacityPerColumn(Ts: number, phiPerKms: number) {
  const x = T21 / Ts;
  // Ground-state share 1 / (1 + 3 e^-x), stimulated emission 1 - e^-x.
  return 3 * C ** 3 * H21.A / (8 * Math.PI * H21.nu ** 3) * -Math.expm1(-x) / (1 + 3 * Math.exp(-x)) * phiPerKms * 1e-5;
}

// ---------------------------------------------------------------- CO
/** CO rotation constant (Hz) and dipole moment (esu cm). */
const CO = { B0: 57.635968e9, mu: 0.11011e-18 };
export const coFrequency = (j: number) => 2 * CO.B0 * j;
export const coEinsteinA = (j: number) =>
  64 * Math.PI ** 4 * coFrequency(j) ** 3 * CO.mu ** 2 / (3 * H * C ** 3) * j / (2 * j + 1);
function coLevel(j: number, T: number) {
  const e = (k: number) => H * CO.B0 * k * (k + 1) / (KB * T);
  let z = 0;
  for (let k = 0; k < 400; k++) { const t = (2 * k + 1) * Math.exp(-e(k)); z += t; if (k > 5 && t < 1e-12 * z) break; }
  return (2 * j + 1) * Math.exp(-e(j)) / z;
}
/** Optical depth per CO column (cm^-2) of J -> J-1 in LTE at Tex, for profile phi (per km/s). */
export function coOpacityPerColumn(j: number, Tex: number, phiPerKms: number) {
  const nu = coFrequency(j);
  return C ** 3 / (8 * Math.PI * nu ** 3) * coEinsteinA(j) * coLevel(j, Tex) * Math.expm1(H * nu / (KB * Tex)) * phiPerKms * 1e-5;
}
/**
 * CO(1-0) of unresolved molecular clouds: N(H2) / W_CO, cm^-2 (K km/s)^-1.
 * Bolatto, Wolfire & Leroy 2013 recommend 2e20 +- 30 % for the Milky Way
 * disc. It holds only where a beam averages many clouds.
 */
export const X_CO = 2e20;

/** Excess brightness of a line over its background: (B(Tex) - I_bg)(1 - e^-tau). */
export const lineExcess = (nu: number, Tex: number, bg: number, tau: number) => (planck(nu, Tex) - bg) * -Math.expm1(-tau);

// ---------------------------------------------------------------- gamma-ray lines
/** Photons per annihilated positron in the 511 keV line: 2 (1 - 3/4 f_Ps), f_Ps the positronium share (0.93-1). */
export const annihilationPhotons = (fPs = 0.97) => 2 * (1 - 0.75 * fPs);
export const E511 = 510998.95 * EV;
/** 26Al: 1808.63 keV, one photon (99.7 %) per decay, mean life 1.03 Myr. */
export const AL26 = { erg: 1.80863e6 * EV, perDecay: 0.997, meanLifeS: 1.034e6 * 3.15576e7, massG: 26 * 1.66054e-24 } as const;

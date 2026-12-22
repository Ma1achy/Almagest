import { C, EV, H, KB, MP, MSUN, assertInDomain, evOfNu, integrateLog, planck } from './domain';
import { freeFreeEmissivity } from './freefree';

// Thermal and compact sources beyond the stars, dust and H II regions the
// renderer already draws.

// ---------------------------------------------------------------- hot gas
/**
 * Emission of 0.5-2 keV X-rays by the Milky Way's hot halo gas, erg cm^3 s^-1
 * per n_e n_H, from the measured brightness and emission measure themselves:
 * 1.5e-12 erg cm^-2 s^-1 deg^-2 at 1.9e-3 cm^-6 pc and 2.2e6 K (Henley &
 * Shelton 2013, arXiv:1306.2312, medians). It includes the metal lines.
 */
export const HALO_GAS = { T: 2.22e6, em: 1.9e-3, brightness: 1.5e-12 } as const;
export const haloSoftEmissivity = () =>
  4 * Math.PI * HALO_GAS.brightness * (180 / Math.PI) ** 2 / (HALO_GAS.em * 3.0856775814913673e18);

/**
 * 4 pi j_nu / (n_e n_H) of hot gas, continuum only (free-free on H and He).
 * Below about 1e7 K the metal lines outshine this; `lineDeficit` says by how
 * much in the 0.5-2 keV band. A line table (AtomDB) replaces it.
 */
export const hotGasContinuum = (nu: number, T: number) =>
  freeFreeEmissivity(nu, T, 1) + 0.0977 * freeFreeEmissivity(nu, T, 2);
export function lineDeficit() {
  const a = 500 * EV / H, b = 2000 * EV / H;
  return haloSoftEmissivity() / integrateLog((nu) => hotGasContinuum(nu, HALO_GAS.T), a, b);
}

// ---------------------------------------------------------------- X-ray binaries
/**
 * Milky Way X-ray binaries, 2-10 keV: 5e28 erg/s per solar mass of stars
 * (low-mass donors) and 5e37 erg/s per solar mass per year of star formation
 * (high-mass donors), Grimm, Gilfanov & Sunyaev 2002 (arXiv:astro-ph/0109239).
 * The brightest dozen sources carry the total, so a galaxy scatters by about
 * two times about this mean; the scene should draw them from the
 * luminosity function as point sources.
 */
export const XRB = { perMsun: 5e28, perSfr: 5e37 } as const;
/** Cut-off power laws, photon index and e-fold (keV): round values for bright low-mass and for pulsar systems. */
const XRB_SHAPE = { lmxb: [1.7, 8], hmxb: [1.0, 20] } as const;
/** L_nu of a binary population of 2-10 keV luminosity l, erg s^-1 Hz^-1. Emitted spectrum, before gas absorption; zero below 0.1 keV, where no shape is measured. */
export function xrayBinarySpectrum(nu: number, kind: keyof typeof XRB_SHAPE, l: number) {
  assertInDomain(nu, 'X-ray binaries');
  const [g, cut] = XRB_SHAPE[kind];
  const f = (e: number) => e ** (1 - g) * Math.exp(-e / cut);
  const keV = evOfNu(nu) / 1e3;
  if (keV < 0.1) return 0;
  return l * f(keV) / integrateLog(f, 2, 10) * H / (1e3 * EV);
}

// ---------------------------------------------------------------- dust beyond 1 mm
/** A_V / tau_353 used by the renderer's named clouds (local-ism.json): 3.1 x 1.49e4. */
const TAU_V_PER_TAU353 = 3.1 * 1.49e4 / 1.0857;
/**
 * Spinning dust intensity per tau_V, erg s^-1 cm^-2 sr^-1 Hz^-1. Amplitude:
 * 8.3e6 uK (Rayleigh-Jeans) per tau_353 at 22.8 GHz over the whole sky
 * (Planck 2015 XXV, arXiv:1506.06660, Table 2; regions span 1.5e6 to 1.5e7).
 * Shape: a log-normal peaking at 21 GHz (their mean peak); its width of
 * 0.6 in ln nu is a typical value, not measured per region.
 */
export function spinningDust(nu: number) {
  assertInDomain(nu, 'spinning dust');
  const shape = (n: number) => Math.exp(-0.5 * (Math.log(n / 21e9) / 0.6) ** 2);
  const n0 = 22.8e9;
  return 2 * KB * 8.3 * n0 * n0 / (C * C) / TAU_V_PER_TAU353 * shape(nu) / shape(n0);
}

/** Thermal dust spectrum carried past 1 mm: j_nu there times this ratio (kappa ~ nu^beta, Planck at T). */
export const dustTail = (nu: number, nu0: number, T: number, beta: number) =>
  (nu / nu0) ** beta * planck(nu, T) / planck(nu0, T);

// ---------------------------------------------------------------- backgrounds behind the galaxy
/** Cosmic X-ray background, 3 keV - 60 keV fit of Gruber et al. 1999 (ApJ 520, 124): I_E = 7.877 E^-0.29 e^(-E / 41.13) keV / (keV cm^2 s sr). Held within 1-100 keV. */
export function cosmicXrayBackground(nu: number) {
  const keV = evOfNu(nu) / 1e3;
  if (keV < 1 || keV > 100) throw new RangeError('cosmic X-ray background: fitted for 1-100 keV');
  return 7.877 * keV ** -0.29 * Math.exp(-keV / 41.13) * H;
}

/** Hydrogen nuclei in a gas mass that includes helium (factor 1.36), solar masses. */
export const hydrogenNuclei = (msun: number) => msun * MSUN / (1.36 * 1.00728 * MP);

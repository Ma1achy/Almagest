import * as det from '../../../../../core/math/det';
import { parsecCm } from '../../../../../core/physics/constants';
import { C, EV, H, KB, MP, MSUN, assertInDomain, evOfNu, integrateLog, planck } from '../../../../../core/physics/light/spectrum/domain';
import { freeFreeEmissivity } from '../../../../../core/physics/light/gas/freefree';

/**
 * Emission of 0.5-2 keV X-rays by the Milky Way's hot halo gas, erg cm^3 s^-1
 * per n_e n_H, from the measured brightness and emission measure themselves:
 * 1.5e-12 erg cm^-2 s^-1 deg^-2 at 1.9e-3 cm^-6 pc and 2.2e6 K (Henley &
 * Shelton 2013, arXiv:1306.2312, medians). It includes the metal lines.
 */
export const HALO_GAS = { T: 2.22e6, em: 1.9e-3, brightness: 1.5e-12 } as const;
export const haloSoftEmissivity = () =>
  4 * Math.PI * HALO_GAS.brightness * det.whole((180 / Math.PI), 2) / (HALO_GAS.em * parsecCm);

// source: Free-free continuum on H and He, lineDeficit compares with AtomDB in the 0.5–2 keV band.
export const hotGasContinuum = (nu: number, T: number) =>
  freeFreeEmissivity(nu, T, 1) + 0.0977 * freeFreeEmissivity(nu, T, 2);
let deficit: number | undefined;
export function lineDeficit() {
  const a = 500 * EV / H, b = 2000 * EV / H;
  return deficit ??= haloSoftEmissivity() / integrateLog((nu) => hotGasContinuum(nu, HALO_GAS.T), a, b);
}

/**
 * Milky Way X-ray binaries, 2-10 keV: 5e28 erg/s per solar mass of stars
 * (low-mass donors) and 5e37 erg/s per solar mass per year of star formation
 * (high-mass donors), Grimm, Gilfanov & Sunyaev 2002 (arXiv:astro-ph/0109239).
 * A dozen bright sources dominate, with galaxy scatter of about a factor of two.
 */
export const XRB = { perMsun: 5e28, perSfr: 5e37 } as const;
// source: ESTIMATE, round bright LMXB/HMXB values (keV)
const XRB_SHAPE = { lmxb: [1.7, 8], hmxb: [1.0, 20] } as const;
export function xrayBinarySpectrum(nu: number, kind: keyof typeof XRB_SHAPE, l: number) {
  assertInDomain(nu, 'X-ray binaries');
  const [g, cut] = XRB_SHAPE[kind];
  const f = (e: number) => det.pow(e, (1 - g)) * det.exp(-e / cut);
  const keV = evOfNu(nu) / 1e3;
  if (keV < 0.1) return 0;
  return l * f(keV) / integrateLog(f, 2, 10) * H / (1e3 * EV);
}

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
  const shape = (n: number) => det.exp(-0.5 * det.whole((det.log(n / 21e9) / 0.6), 2));
  const n0 = 22.8e9;
  return 2 * KB * 8.3 * n0 * n0 / (C * C) / TAU_V_PER_TAU353 * shape(nu) / shape(n0);
}

export const dustTail = (nu: number, nu0: number, T: number, beta: number) =>
  det.pow((nu / nu0), beta) * planck(nu, T) / planck(nu0, T);

export const hydrogenNuclei = (msun: number) => msun * MSUN / (1.36 * 1.00728 * MP);

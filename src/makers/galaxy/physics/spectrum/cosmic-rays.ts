import {
  C, EV, H, KB, MEC2, MEC2_EV, QE, SIGMA_T, assertInDomain, evOfNu, integrateLog,
} from '../../../../core/light/spectrum-domain';
import { plasmaFrequency } from './freefree';
import type { PhotonField } from './opacity';

// Emission by cosmic rays: pion decay, bremsstrahlung, inverse Compton and
// synchrotron, from one pair of particle spectra. Local interstellar
// spectra are measured at the Sun and past the heliopause; a galaxy scales
// them by position (DESIGN.md).

// ---------------------------------------------------------------- particle spectra
const GEV = 1e9 * EV;
const MP_GEV = 0.93827209, MPI_GEV = 0.1349768;
const beta2 = (t: number, m: number) => t * (t + 2 * m) / (t + m) ** 2;

/**
 * Local interstellar protons, m^-2 s^-1 sr^-1 GeV^-1 at kinetic energy t
 * (GeV). Bisschoff, Potgieter & Aslam 2019 (arXiv:1902.10438) Eq. 14, fitted to
 * Voyager 1 and PAMELA over 4 MeV - 100 GeV.
 */
export function protonLIS(t: number) {
  const q = 0.7 ** 0.98;
  return 2620 / beta2(t, MP_GEV) * t ** 1.1 * ((t ** 0.98 + q) / (1 + q)) ** -4 + 30 * t * t * ((t + 8) / 9) ** -12;
}

/** Gaisser 2012 (arXiv:1111.6675) Table 1, Galactic populations 1 and 2: [Z, A, a1, gamma1, a2]; cutoffs 4 and 30 PV, gamma2 = 1.4. */
const NUCLEI = [[1, 1, 7860, 1.66, 20], [2, 4, 3550, 1.58, 20], [7, 14, 2200, 1.63, 13.4], [13, 26.98, 1430, 1.67, 13.4], [26, 55.85, 2120, 1.63, 13.4]] as const;
/** Galactic nucleons (all nuclei), m^-2 s^-1 sr^-1 GeV^-1 at energy per nucleon e (GeV). Extragalactic population 3 is left out: it does not fill the disc's gas in excess of elsewhere. */
export function nucleonFlux(e: number) {
  let s = 0;
  for (const [z, a, a1, g1, a2] of NUCLEI) {
    const E = a * e;
    s += a * (a1 * E ** -g1 * Math.exp(-E / (z * 4e6)) + a2 * E ** -1.4 * Math.exp(-E / (z * 3e7)));
  }
  // The table is E dN/dE, the same per nucleus and per nucleon.
  return s / e;
}
/** Protons plus everything heavier, on gas with helium and metals: 1.78 times pp (Casandjian 2015, arXiv:1506.00047, sec. 9.1). */
const NUCLEAR = 1.78;
/** Per nucleon of a nucleus on ISM gas, relative to pp: 5.12 / 4 for helium (same table). */
const PER_NUCLEON = 1.28;
/** Flux that, multiplied by the pp cross-section, gives the interaction rate per hydrogen atom. */
export function effectiveProtonFlux(t: number) {
  const lo = NUCLEAR * protonLIS(t);
  if (t < 50) return lo;
  const hi = PER_NUCLEON * nucleonFlux(t + MP_GEV);
  // Cross-fade over 50-500 GeV, where both are fitted to data.
  const w = Math.min(1, Math.log(t / 50) / Math.log(10));
  return Math.exp((1 - w) * Math.log(lo) + w * Math.log(Math.max(hi, 1e-300)));
}

/**
 * Local interstellar electrons plus positrons, m^-2 s^-1 sr^-1 GeV^-1.
 * Bisschoff et al. 2019 Eqs. 12-13 to 100 GeV; above, the slopes and break
 * DAMPE measured (Nature 552, 63: 3.1 to 3.9 at 0.9 TeV), joined in value.
 * Nothing measures 0.08-1 GeV directly: Voyager stops below it and the Sun
 * holds it back at Earth. Fermi's local gamma rays prefer 3-10 times fewer
 * electrons there (Casandjian 2015), 408 MHz radio does not; DESIGN.md sec. 8.
 */
export function electronLIS(t: number): number {
  const me = MEC2_EV / 1e9;
  if (t <= 100) {
    const b = beta2(t, me), q = 0.2 ** 1.1;
    return 255 / b / t * ((t + 0.63) / 1.63) ** -2.43 + 6.4 * t * t * ((t + 15) / 16) ** -26 +
      25 / b * t ** 0.1 * ((t ** 1.1 + q) / (1 + q)) ** -3.31 + 23 * Math.sqrt(t) * ((t + 2.2) / 3.2) ** -9.5;
  }
  const s = (e: number) => e ** -3.1 * (1 + (e / 900) ** 8) ** (-0.8 / 8);
  return electronLIS(100) * s(t) / s(100);
}
/** Flux (per m^2 s sr GeV) to number density per GeV (cm^-3), at speed beta c. */
const density = (flux: number, b: number) => 4 * Math.PI * flux * 1e-4 / (b * C);

// ---------------------------------------------------------------- pion decay
/** Inelastic pp cross-section, cm^2 (Kelner et al. 2006, arXiv:astro-ph/0606058, Eq. 79), at total energy e (GeV). */
export function sigmaPP(e: number) {
  const th = 1.22;
  if (e <= th) return 0;
  const l = Math.log(e / 1e3);
  return 1e-27 * (34.3 + 1.88 * l + 0.25 * l * l) * (1 - (th / e) ** 4) ** 2;
}
/** Photon spectrum per collision, x = E_gamma / E_p (Kelner et al. 2006 Eq. 58, a fit to SIBYLL that counts eta mesons; E_p above 0.1 TeV). */
export function kelnerGamma(x: number, eTeV: number) {
  if (x >= 1) return 0;
  const l = Math.log(eTeV);
  const B = 1.30 + 0.14 * l + 0.011 * l * l, b = 1 / (1.79 + 0.11 * l + 0.008 * l * l), k = 1 / (0.801 + 0.049 * l + 0.014 * l * l);
  const y = x ** b, D = 1 + k * y * (1 - y);
  return B * Math.log(x) / x * ((1 - y) / D) ** 4 * (1 / Math.log(x) - 4 * b * y / (1 - y) - 4 * k * b * y * (1 - 2 * y) / D);
}
/** Threshold proton kinetic energy for one pion, GeV. */
const T_TH = 2 * MPI_GEV + MPI_GEV ** 2 / (2 * MP_GEV);
/** Inclusive pi0 cross-section, cm^2, at proton kinetic energy t (GeV): Kafexhiu et al. 2014 (PRD 90, 123014; arXiv:1406.7369) Eqs. 1-7, measured data to 2 GeV and Geant 4 above. */
export function sigmaPi0(t: number) {
  if (t <= T_TH) return 0;
  if (t < 2) {
    const s = 2 * MP_GEV * (t + 2 * MP_GEV), rs = Math.sqrt(s);
    const eta = Math.sqrt(Math.max(0, (s - MPI_GEV ** 2 - 4 * MP_GEV ** 2) ** 2 - 16 * MPI_GEV ** 2 * MP_GEV ** 2)) / (2 * MPI_GEV * rs);
    const M = 1.1883, G = 0.2264, g = Math.sqrt(M * M * (M * M + G * G));
    const K = Math.sqrt(8) * M * G * g / (Math.PI * Math.sqrt(M * M + g));
    const bw = MP_GEV * K / (((rs - MP_GEV) ** 2 - M * M) ** 2 + M * M * G * G);
    const one = 7.66e-3 * eta ** 1.95 * (1 + eta + eta ** 5) * bw ** 1.86;
    return 1e-27 * (one + (t < 0.56 ? 0 : 5.7 / (1 + Math.exp(-9.3 * (t - 1.4)))));
  }
  const l = Math.log(t / T_TH);
  const inel = (30.7 - 0.96 * l + 0.18 * l * l) * (1 - (T_TH / t) ** 1.9) ** 3;
  const q = (t - T_TH) / MP_GEV, x = (t - 3) / MP_GEV;
  const n = t < 5 ? -6e-3 + 0.237 * q - 0.023 * q * q
    : 0.728 * x ** 0.2503 * (1 + Math.exp(-0.596 * x ** 0.117)) * (1 - Math.exp(-0.491 * x ** 0.25));
  return 1e-27 * inel * n;
}
/** d sigma / d E_gamma, cm^2 GeV^-1 (same paper, Eqs. 8-15, Geant 4 coefficients, Tables V and VII). */
export function pionGammaCrossSection(t: number, eg: number) {
  if (t <= T_TH) return 0;
  const s = 2 * MP_GEV * (t + 2 * MP_GEV), rs = Math.sqrt(s);
  const eCm = (s - 4 * MP_GEV ** 2 + MPI_GEV ** 2) / (2 * rs), pCm = Math.sqrt(Math.max(0, eCm * eCm - MPI_GEV ** 2));
  const gCm = (t + 2 * MP_GEV) / rs, ePi = gCm * (eCm + pCm * Math.sqrt(1 - 1 / (gCm * gCm)));
  const gPi = ePi / MPI_GEV, eMax = MPI_GEV / 2 * (gPi + Math.sqrt(gPi * gPi - 1));
  const Y = eg + MPI_GEV ** 2 / (4 * eg), yMax = eMax + MPI_GEV ** 2 / (4 * eMax), X = (Y - MPI_GEV) / (yMax - MPI_GEV);
  if (X >= 1) return 0;
  const th = t / MP_GEV, q = (t - 1) / MP_GEV;
  const mu = t > 1 ? 1.25 * q ** 1.25 * Math.exp(-1.25 * q) : 0;
  const [a, b, g] = t <= 1 ? [1, 3.29 - 0.2 * th ** -1.5, 0] : t <= 4 ? [1, mu + 2.45, mu + 1.45]
    : t <= 20 ? [1, 1.5 * mu + 4.95, mu + 1.5] : t <= 100 ? [0.5, 4.2, 1] : [0.5, 4.9, 1];
  const [b1, b2, b3] = t < 5 ? [9.53, 0.52, 0.054] : [9.13, 0.35, 9.7e-3];
  const amax = sigmaPi0(t) * (t < 1 ? 5.9 / ePi : b1! * th ** -b2! * Math.exp(b3! * Math.log(th) ** 2) / MP_GEV);
  return amax * (1 - X ** a!) ** b! / (1 + X * yMax / (3 * MPI_GEV)) ** g!;
}
/** Proton energy (GeV) where the cross-section passes from the Geant 4 fit to the SIBYLL fit, the lower limit of the latter. */
const T_JOIN = 100;
/**
 * Photons s^-1 sr^-1 GeV^-1 per hydrogen atom from pion decay, for the local
 * cosmic rays (flux in m^-2). Protons below 100 GeV use Kafexhiu et al.,
 * above it Kelner et al., each in its own range. Fermi's local emissivity is the
 * check.
 */
export function pionEmissivity(eGev: number, flux = effectiveProtonFlux) {
  const t0 = Math.max(T_TH, eGev) * 1.0001, t1 = Math.max(t0, T_JOIN);
  const lo = integrateLog((t) => flux(t) * pionGammaCrossSection(t, eGev), t0, t1, 240);
  const hi = integrateLog((t) => sigmaPP(t + MP_GEV) * flux(t) * kelnerGamma(eGev / t, t / 1e3) / t, t1, t1 * 1e5, 300);
  return 1e-4 * (lo + hi);
}

// ---------------------------------------------------------------- bremsstrahlung on gas
/** Electron bremsstrahlung per hydrogen atom, photons s^-1 sr^-1 GeV^-1, in the screened limit with helium at 10 % by number. */
export function bremsEmissivity(eGev: number, flux = electronLIS) {
  // A / (N_A X0): the PDG radiation lengths of hydrogen and helium.
  const perH = 1.008 / (6.02214076e23 * 63.04) + 0.0977 * 4.0026 / (6.02214076e23 * 94.32);
  const me = MEC2_EV / 1e9;
  return 1e-4 * perH / eGev * integrateLog((t) => {
    const e = t + me, y = eGev / e;
    return y < 1 ? flux(t) * (4 / 3 * (1 - y) + y * y) : 0;
  }, eGev, eGev * 1e5 + 1, 400);
}

// ---------------------------------------------------------------- inverse Compton
/** Blumenthal & Gould 1970 kernel, exact in Klein-Nishina: dN / (dt dE1) for one electron on photons of density n(eps). */
function comptonKernel(g: number, eps: number, e1: number) {
  const E = g * MEC2, G = 4 * eps * g / MEC2, x = e1 / E;
  if (x >= G / (1 + G)) return 0;
  const q = x / (G * (1 - x));
  if (q <= 1 / (4 * g * g) || q > 1) return 0;
  return 3 / 4 * SIGMA_T * C / (g * g) / eps * (2 * q * Math.log(q) + (1 + 2 * q) * (1 - q) + 0.5 * (G * q) ** 2 / (1 + G * q) * (1 - q));
}
/** 4 pi j_nu from inverse Compton, erg s^-1 cm^-3 Hz^-1, for an electron flux on an isotropic field. */
export function inverseComptonEmissivity(nu: number, field: PhotonField, flux = electronLIS) {
  assertInDomain(nu, 'inverse Compton');
  const e1 = H * nu, kT = KB * field.T, me = MEC2_EV / 1e9;
  const norm = field.u / (7.5657e-15 * field.T ** 4) * 8 * Math.PI / (H * C) ** 3;
  // The softest electrons that can reach e1 from photons of 25 kT.
  const gMin = Math.max(1.02, 0.5 * (e1 / MEC2 + Math.sqrt((e1 / MEC2) ** 2 + e1 / (25 * kT))));
  if (gMin * me > 1e8) return 0;
  return H * e1 * integrateLog((g) => {
    const t = (g - 1) * me, n = density(flux(t), Math.sqrt(1 - 1 / (g * g))) * me;
    return n * integrateLog((eps) => norm * eps * eps / Math.expm1(eps / kT) * comptonKernel(g, eps, e1), 1e-3 * kT, 25 * kT, 60);
  }, gMin, Math.min(gMin * 1e5, 1e11), 160);
}

// ---------------------------------------------------------------- synchrotron
/** Synchrotron F averaged over isotropic pitch angles, x = nu / nu_c with nu_c = 3 e B gamma^2 / (4 pi m c): Aharonian, Kelner & Prosekin 2010 (arXiv:1006.1045) Eq. D7, to 0.2 %. */
export function synchrotronG(x: number) {
  if (x > 600) return 0;
  const c = Math.cbrt(x), c2 = c * c, c4 = c2 * c2;
  return 1.808 * c / Math.sqrt(1 + 3.4 * c2) * (1 + 2.21 * c2 + 0.347 * c4) / (1 + 1.353 * c2 + 0.217 * c4) * Math.exp(-x);
}
/**
 * 4 pi j_nu of the electrons in a field of b gauss, erg s^-1 cm^-3 Hz^-1.
 * ne (cm^-3) adds the Razin effect: in a plasma the beaming angle widens and
 * emission dies below about 20 n_e / B (Hz), long before the plasma cutoff.
 */
export function synchrotronEmissivity(nu: number, b: number, ne = 0, flux = electronLIS) {
  assertInDomain(nu, 'synchrotron');
  const r = (plasmaFrequency(ne) / nu) ** 2;
  if (r >= 1) return 0;
  const me = MEC2_EV / 1e9, nuB = 3 * QE * b / (4 * Math.PI * MEC2) * C;
  const gRef = Math.sqrt(nu / nuB), norm = Math.sqrt(3) * QE ** 3 * b / MEC2;
  return norm * integrateLog((g) => {
    if (g < 1.0005) return 0;
    const f = 1 + g * g * r;
    return density(flux((g - 1) * me), Math.sqrt(1 - 1 / (g * g))) * me *
      synchrotronG(nu / (nuB * g * g) * f ** 1.5) / Math.sqrt(f);
  }, Math.max(1.001, gRef / 30), Math.max(gRef * 1e3, 1e3), 300);
}

/** Photons per s sr GeV to 4 pi nu L_nu style power: E^2 q 4 pi in erg s^-1. */
export const powerPerLogE = (eGev: number, q: number) => 4 * Math.PI * eGev * eGev * q * GEV;
export const gevOfNu = (nu: number) => evOfNu(nu) / 1e9;

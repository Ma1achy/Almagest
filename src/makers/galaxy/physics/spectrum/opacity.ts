import table from '../data/light/grain-optics.json';
import { ISM_OFFSET } from '../abundances';
import { grainAlbedo, grainG, grainK } from '../dust/grain';
import {
  ALPHA, C, EV, H, KB, MEC2, MEC2_EV, R_E, SIGMA_T, T_CMB, assertInDomain, evOfNu, umOfNu, type Basis,
} from '../../../../core/light/spectrum-domain';

// Extinction of the neutral and ionised medium from kilohertz to 1e20 eV.
//
// Two carriers, because the scene stores two: gas per hydrogen nucleus
// (cm^2), and dust per unit tau_V. Between 0.0912 and 1000 um the dust is
// exactly the renderer's grain table (makers/galaxy/physics/dust/grain.ts), so optical results do
// not change. Free-free and plasma opacity live in freefree.ts because they
// follow n_e^2, not a column.

// ---------------------------------------------------------------- photoionisation

type Fit = readonly [eTh: number, e0: number, s0: number, ya: number, p: number, yw: number, y0: number, y1: number];
/** Verner et al. 1996 (ApJ 465, 487; arXiv:astro-ph/9601009) Table 1, Eq. 1; fitted to 50 keV. */
const VERNER = {
  HI: [13.6, 0.4298, 5.475e4, 32.88, 2.963, 0, 0, 0],
  HeI: [24.59, 13.61, 949.2, 1.469, 3.188, 2.039, 0.4434, 2.136],
  HeII: [54.42, 1.72, 1.369e4, 32.88, 2.963, 0, 0, 0],
} as const satisfies Record<string, Fit>;

/** Photoionisation cross-section, cm^2; zero below threshold. */
export function photoionisation(ion: keyof typeof VERNER, eV: number) {
  const [eTh, e0, s0, ya, p, yw, y0, y1] = VERNER[ion];
  if (eV < eTh) return 0;
  const x = eV / e0 - y0, y = Math.hypot(x, y1);
  return 1e-18 * s0 * ((x - 1) ** 2 + yw * yw) * y ** (0.5 * p - 5.5) * (1 + Math.sqrt(y / ya)) ** -p;
}

/**
 * Bethell & Bergin 2011 (ApJ 740, 7; arXiv:1107.3515) Table 2: cross-section
 * per H nucleus = 1e-24 (c0 + c1 E + c2 E^2) E^-3 cm^2, E in keV, for
 * Asplund et al. (2009) abundances: H2 + He alone, the gas phase, and the
 * solid phase. Columns: lower edge, then three triples.
 */
const BB11 = [
  [0.03, 14.3, 722, -4190, 14.2, 727, -4130, 0.0344, -1.62, 88.2],
  [0.055, 22.3, 432, -1530, 22, 445, -1550, -0.147, 4.19, 48.1],
  [0.1, 31.5, 246, -578, 31, 263, -614, -0.677, 14.9, 9.6],
  [0.165, 42, 120, -198, 43.7, 112, -165, -1.12, 23.6, -16.2],
  [0.284, 51.5, 50, -68.7, 49, 86, -103, 0.188, 24.6, -1.09],
  [0.4, 58.1, 16.8, -26.4, 58.6, 36.9, -39.9, -3.57, 55.5, -37.9],
  [0.532, 63.2, -2.37, -8.44, 48, 130, -82.2, -8.24, 89.6, -48.1],
  [0.708, 66.8, -12.5, -1.18, 77.4, 46.3, -22, 57.1, -49.9, 52.1],
  [0.867, 69.4, -17.5, 1.2, 80.1, 69.8, -28.3, 9.11, 72.7, -20.8],
  [1.303, 71.6, -22.3, 3.56, 117, 7.43, -1.87, -8.71, 106, -25.7],
  [1.84, 66.6, -16.8, 2.06, 107, 16, -3.75, 34.9, 72.4, -11.4],
  [2.471, 61.4, -12.6, 1.21, 106, 13.6, -2.63, 23.6, 85.1, -11.3],
  [3.21, 56.6, -9.6, 0.75, 138, -1.99, -0.179, 116, 28.2, -2.55],
  [4.038, 48.4, -5.8, 0.308, 142, -4.7, 0.239, 191, -2.92, 1.09],
  [7.111, 40.5, -3.43, 0.128, 138, -3.36, 0.133, 812, -74.7, 6.49],
  [8.331, 37.8, -2.8, 0.091, 88.9, 8.15, -0.547, -33, 137, -6.39],
] as const;
const BB_LO = 30, BB_HI = 1e4;
/** O/H of the Bethell & Bergin mixture (Asplund et al. 2009). */
const BB_OH = 8.69;

/** Published fit, eV in 30 eV - 10 keV. Column 0 H2 + He, 1 gas, 2 dust. */
export function bethellBergin(eV: number, column: 0 | 1 | 2) {
  if (!(eV >= BB_LO && eV <= BB_HI)) throw new RangeError('Bethell & Bergin 2011 covers 30 eV to 10 keV');
  const e = eV / 1e3;
  let r: (typeof BB11)[number] = BB11[0];
  for (const q of BB11) if (e >= q[0]) r = q;
  const k = 1 + 3 * column;
  return 1e-24 * (r[k]! + r[k + 1]! * e + r[k + 2]! * e * e) / e ** 3;
}

/**
 * Metals in the gas phase per H nucleus at 12 + log(O/H) = oh on the
 * renderer's scale: the gas column less H2 + He. Held flat from 30 eV to the
 * hydrogen edge, where it is under 1 % of hydrogen, and E^-3 above 10 keV,
 * where Compton scattering takes over (extrapolated at both ends).
 */
export function gasMetals(eV: number, oh = 8.69) {
  if (eV < VERNER.HI[0]) return 0;
  const e = Math.min(Math.max(eV, BB_LO), BB_HI);
  const s = Math.max(0, bethellBergin(e, 1) - bethellBergin(e, 0));
  return s * (eV > BB_HI ? (BB_HI / eV) ** 3 : 1) * 10 ** (oh + ISM_OFFSET - BB_OH);
}

// ---------------------------------------------------------------- electrons and nuclei

/** Klein-Nishina total cross-section, cm^2. */
export function kleinNishina(eV: number) {
  const x = eV / MEC2_EV;
  if (x < 1e-2) return SIGMA_T * (1 - 2 * x + 5.2 * x * x - 13.3 * x ** 3 + 1144 / 35 * x ** 4);
  const l = Math.log1p(2 * x);
  return 0.75 * SIGMA_T * ((1 + x) / x ** 3 * (2 * x * (1 + x) / (1 + 2 * x) - l) + l / (2 * x) - (1 + 3 * x) / (1 + 2 * x) ** 2);
}

/** Radiation lengths, g cm^-2 (Particle Data Group): the screened limit is sigma = 7 A / (9 N_A X0). */
const PAIR = { H: { z: 1, x0: 63.04, a: 1.008 }, He: { z: 2, x0: 94.32, a: 4.0026 } } as const;

/**
 * e+e- pair production in the field of one atom's nucleus and electrons.
 * Unscreened Born cross-section (Maximon 1968: a threshold series below
 * k = 4, the asymptotic expansion above), passing smoothly to the completely
 * screened limit. The electron term reuses the nuclear shape from its own
 * threshold of 4 m c^2.
 */
export function pairOnAtom(eV: number, atom: keyof typeof PAIR) {
  const { z, x0, a } = PAIR[atom];
  const born = (k: number) => {
    if (k <= 2) return 0;
    if (k < 4) {
      const r = (2 * k - 4) / (k + 2 + 2 * Math.sqrt(2 * k));
      return 2 * Math.PI / 3 * ((k - 2) / k) ** 3 * (1 + r / 2 + 23 * r * r / 40 + 11 * r ** 3 / 60 + 29 * r ** 4 / 960);
    }
    const l = Math.log(2 * k), q = (2 / k) ** 2;
    return 28 / 9 * l - 218 / 27 + q * (6 * l - 7 / 2 + 2 / 3 * l ** 3 - l * l - Math.PI ** 2 / 3 * l + 2 * 1.2020569 + Math.PI ** 2 / 6);
  };
  const k = eV / MEC2_EV;
  const bare = ALPHA * R_E ** 2 * (z * z * born(k) + z * born(k / 2));
  const limit = 7 / 9 * a / (6.02214076e23 * x0);
  return bare / (1 + (bare / limit) ** 4) ** 0.25;
}

// ---------------------------------------------------------------- gas per hydrogen nucleus

export interface GasState {
  /** Shares of hydrogen nuclei in H2 and in H+; the rest is atomic. */
  h2: number;
  hii: number;
  /** Total 12 + log(O/H), renderer scale. */
  oh: number;
}
export const ATOMIC: GasState = { h2: 0, hii: 0, oh: 8.69 };
/** Helium per hydrogen (Nicholls et al. 2017, as abundances.ts at solar). */
export const HE_PER_H = 0.0977;
/** H2 photoionisation per nucleus over atomic H: 2.85 / 2 (Wilms, Allen & McCray 2000 sec. 2.1), above the 15.43 eV edge. */
const H2_OVER_H = 2.85 / 2, H2_EDGE = 15.43;

/**
 * Extinction by gas, cm^2 per hydrogen nucleus. Continuum only: no Lyman or
 * Lyman-Werner lines, no carbon edge between 912 and 1101 A, so the
 * ultraviolet the renderer already draws is unchanged. Hydrogen's 13.6 eV
 * edge is a real jump. `basis` says where the number rests on a trend carried
 * past its fit: metals at 13.6-30 eV, and photoelectric absorption above
 * 10 keV while it is still over 1 % of the total. Above it every electron scatters as if free: for
 * hydrogen the coherent and incoherent parts sum to that exactly.
 */
export function gasCrossSection(nu: number, s: GasState = ATOMIC) {
  assertInDomain(nu, 'gas cross-section');
  const eV = evOfNu(nu), edge = VERNER.HI[0];
  const h = photoionisation('HI', eV);
  const photo = (1 - s.h2 - s.hii) * h + s.h2 * (eV >= H2_EDGE ? H2_OVER_H * h : 0) +
    HE_PER_H * ((1 - s.hii) * photoionisation('HeI', eV) + s.hii * photoionisation('HeII', eV)) + gasMetals(eV, s.oh);
  const scatter = (eV >= edge ? 1 + 2 * HE_PER_H : s.hii * (1 + HE_PER_H)) * kleinNishina(eV);
  const pair = eV > 2 * MEC2_EV ? pairOnAtom(eV, 'H') + HE_PER_H * pairOnAtom(eV, 'He') : 0;
  const total = photo + scatter + pair;
  const basis: Basis = eV < edge ? 'theory' : eV < BB_LO ? 'extrapolated' : eV <= BB_HI ? 'measured' : photo > 0.01 * total ? 'extrapolated' : 'theory';
  return { photo, scatter, pair, total, basis };
}

// ---------------------------------------------------------------- dust per unit tau_V

const TAU_V_PER_H = table.cExtVPerH[0]!;
const UM_LO = table.lambdaUm[0]!, UM_HI = table.lambdaUm[table.lambdaUm.length - 1]!;
const EV_EDGE = H * C / (UM_LO * 1e-4) / EV;
/** Submillimetre slope: kappa ~ lambda^-1.68 over 700 um to 1 cm (Li & Draine 2001, ApJ 554, 778, to 10 %). Planck fits give 1.5-1.8. */
export const DUST_BETA = 1.68;

/** tau_sca / tau_V: 0.15 A_V (E / keV)^-1.8 (Draine & Bond 2004). X-ray halos measure 2-4 times less (Predehl & Schmitt 1995). */
const xrayScatter = (keV: number) => 0.15 * 1.0857 * keV ** -1.8;
const logMix = (x: number, x0: number, y0: number, x1: number, y1: number) =>
  y0 * (y1 / y0) ** (Math.log(x / x0) / Math.log(x1 / x0));

/** Median scattering angle in X-rays, arcsec (Draine 2003, ApJ 598, 1026, Eq. 9; E > 0.5 keV). */
export const xrayHaloArcsec = (keV: number) => 360 / keV;
function xrayG(keV: number) {
  const t = xrayHaloArcsec(keV) / 206264.806, X = (Math.PI / t) ** 2;
  // <theta^2> / 2 of dsigma/dOmega ~ (1 + theta^2 / theta_50^2)^-2 (Draine 2003 Eq. 10).
  return 1 - 0.5 * t * t * (Math.log1p(X) - X / (1 + X));
}

export interface DustOptics { k: number; albedo: number; g: number; basis: Basis }

/** Dust extinction over tau_V, albedo and asymmetry, at any frequency. */
export function dustOptics(nu: number, rV = 3.1): DustOptics {
  assertInDomain(nu, 'dust optics');
  const um = umOfNu(nu);
  if (um >= UM_LO && um <= UM_HI) return { k: grainK(um, rV), albedo: grainAlbedo(um, rV), g: grainG(um, rV), basis: 'measured' };
  if (um > UM_HI) return { k: grainK(UM_HI, rV) * (UM_HI / um) ** DUST_BETA, albedo: 0, g: 0, basis: 'extrapolated' };
  const eV = evOfNu(nu), keV = eV / 1e3;
  const k0 = grainK(UM_LO, rV), a0 = grainAlbedo(UM_LO, rV);
  const absAt = (e: number) => bethellBergin(e, 2) / TAU_V_PER_H;
  const abs = eV < BB_LO ? logMix(eV, EV_EDGE, k0 * (1 - a0), BB_LO, absAt(BB_LO))
    : eV <= BB_HI ? absAt(eV) : absAt(BB_HI) * (BB_HI / eV) ** 3;
  const sca = keV < 0.8 ? logMix(eV, EV_EDGE, k0 * a0, 800, xrayScatter(0.8))
    : keV <= 10 ? xrayScatter(keV) : xrayScatter(10) * (10 / keV) ** 2;
  const g = keV < 0.5 ? 1 - logMix(eV, EV_EDGE, 1 - grainG(UM_LO, rV), 500, 1 - xrayG(0.5)) : xrayG(keV);
  const k = abs + sca;
  return { k, albedo: k > 0 ? sca / k : 0, g, basis: eV >= 800 && eV <= BB_HI ? 'theory' : 'extrapolated' };
}

// ---------------------------------------------------------------- photon-photon pairs

/** Breit-Wheeler cross-section at centre-of-mass s = E eps (1 - cos) / (2 m^2 c^4). */
export function breitWheeler(s: number) {
  if (s <= 1) return 0;
  const b2 = 1 - 1 / s, b = Math.sqrt(b2);
  // (1 + b) / (1 - b) = (1 + b)^2 s keeps precision far above threshold.
  return 3 / 16 * SIGMA_T * (1 / s) * ((3 - b2 * b2) * Math.log((1 + b) ** 2 * s) - 2 * b * (2 - b2));
}
// phi(x) = int_1^x s sigma(s) ds, tabulated in ln x.
const PHI_N = 1200, PHI_MAX = 60;
const PHI = (() => {
  const t = new Float64Array(PHI_N + 1), h = PHI_MAX / PHI_N;
  const f = (l: number) => { const s = Math.exp(l); return s * s * breitWheeler(s); };
  for (let i = 1; i <= PHI_N; i++) t[i] = t[i - 1]! + h / 6 * (f((i - 1) * h) + 4 * f((i - 0.5) * h) + f(i * h));
  return t;
})();
function phi(x: number) {
  if (x <= 1) return 0;
  const u = Math.log(x) / PHI_MAX * PHI_N, i = Math.min(Math.floor(u), PHI_N - 1);
  return PHI[i]! + (u - i) * (PHI[i + 1]! - PHI[i]!);
}

/** A target photon field: a blackbody at T whose energy density is u (erg cm^-3). */
export interface PhotonField { name: string; T: number; u: number }
const A_RAD = 7.5657e-15;
export const CMB: PhotonField = { name: 'CMB', T: T_CMB, u: A_RAD * T_CMB ** 4 };
/**
 * Extragalactic background light as three diluted blackbodies: stars, warm
 * and cold dust, 24, 5 and 27 nW m^-2 sr^-1 (round values of direct counts).
 * Good to a factor of about 2; it matters only over tens of megaparsecs.
 */
export const EBL: PhotonField[] = [[3500, 24], [250, 5], [24, 27]].map(([T, nW]) =>
  ({ name: 'EBL', T: T!, u: 4 * Math.PI / C * nW! * 1e-6 }));

/** Extinction per cm of a gamma ray by pair production on an isotropic photon field. */
export function photonPairOpacity(nu: number, field: PhotonField) {
  assertInDomain(nu, 'photon-photon opacity');
  const e = H * nu, kT = KB * field.T;
  const eMin = MEC2 * MEC2 / e;
  if (eMin / kT > 600) return 0;
  // (2 m^4 c^8 / E^2) int n(eps) / eps^2 phi(E eps / m^2 c^4) d eps.
  const norm = field.u / (A_RAD * field.T ** 4) * 8 * Math.PI / (H * C) ** 3;
  const lo = Math.log(eMin), hi = Math.log(Math.max(60 * kT, eMin * 1.0001) + eMin), n = 600, h = (hi - lo) / n;
  let s = 0;
  for (let i = 0; i <= n; i++) {
    const eps = Math.exp(lo + i * h);
    s += (i % n ? 1 : 0.5) * eps / Math.expm1(eps / kT) * phi(eps / eMin);
  }
  return 2 * eMin * eMin * norm * s * h;
}

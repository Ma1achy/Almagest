import { C, H, KB, ME, QE, RYDBERG, assertInDomain, planck } from '../../../../core/light/spectrum-domain';

// Thermal free-free emission and absorption of ionised gas, one formula from
// kilohertz radio to the bremsstrahlung X-rays of hot gas. Kirchhoff's law
// ties the two, so a deep region goes to B_nu(T_e).

/**
 * Thermally averaged non-relativistic Gaunt factor <g_ff>(gamma^2, u), van
 * Hoof et al. 2014 (MNRAS 444, 420; arXiv:1407.5048) Table 3: rows
 * log10 u = -8..8, columns log10 gamma^2 = -4..4, with gamma^2 = Z^2 Ry / kT
 * and u = h nu / kT. Their online table is finer; this printed grid with
 * cubic interpolation is good to about 2 %.
 */
const GFF = [
  [10.601, 10.598, 10.573, 10.449, 10.073, 9.4852, 8.8548, 8.2207, 7.5863],
  [9.3319, 9.328, 9.3033, 9.1795, 8.8036, 8.216, 7.5859, 6.9524, 6.3194],
  [8.0624, 8.0586, 8.034, 7.9103, 7.5347, 6.9477, 6.319, 5.6882, 5.0606],
  [6.7931, 6.7894, 6.7651, 6.6421, 6.2678, 5.6835, 5.0601, 4.4399, 3.8322],
  [5.5243, 5.5213, 5.4983, 5.378, 5.0091, 4.4354, 3.8318, 3.2474, 2.7008],
  [4.2581, 4.2577, 4.2402, 4.1307, 3.7818, 3.2438, 2.7011, 2.2128, 1.8041],
  [3.0049, 3.0125, 3.0153, 2.9436, 2.6563, 2.2134, 1.8072, 1.4932, 1.2769],
  [1.8154, 1.8368, 1.8882, 1.9244, 1.7826, 1.5086, 1.2884, 1.1506, 1.0743],
  [0.85319, 0.88158, 0.96976, 1.1697, 1.2937, 1.1987, 1.1033, 1.0502, 1.0237],
  [0.31011, 0.32829, 0.38999, 0.58929, 0.9726, 1.1285, 1.0825, 1.042, 1.0202],
  [0.10069, 0.10796, 0.13352, 0.22811, 0.51717, 0.95609, 1.1065, 1.0693, 1.0355],
  [0.031978, 0.034445, 0.043211, 0.07718, 0.19973, 0.51461, 0.95479, 1.1042, 1.068],
  [0.010121, 0.010918, 0.01376, 0.024936, 0.067503, 0.1987, 0.51462, 0.95466, 1.104],
  [0.0032014, 0.003455, 0.0043608, 0.0079393, 0.021807, 0.067151, 0.1987, 0.51462, 0.95465],
  [0.0010124, 0.0010928, 0.0013799, 0.002516, 0.0069428, 0.021693, 0.067151, 0.1987, 0.51462],
  [0.00032017, 0.0003456, 0.00043647, 0.00079618, 0.0022002, 0.0069065, 0.021693, 0.067151, 0.1987],
  [0.00010125, 0.00010929, 0.00013803, 0.00025183, 0.00069624, 0.0021887, 0.0069065, 0.021693, 0.067151],
];
const LN10 = Math.LN10;
const LOG_G = GFF.map((r) => r.map(Math.log));

const cubic = (p: number[], t: number) => {
  const [a, b, c, d] = p as [number, number, number, number];
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
};
function row(r: number[], x: number) {
  const i = Math.min(Math.max(Math.floor(x), 0), r.length - 2);
  const at = (k: number) => k < 0 ? 2 * r[0]! - r[1]! : k >= r.length ? 2 * r[r.length - 1]! - r[r.length - 2]! : r[k]!;
  return cubic([at(i - 1), at(i), at(i + 1), at(i + 2)], x - i);
}

/** Thermal Gaunt factor at temperature T (K) for ion charge Z. */
export function gauntFF(nu: number, T: number, Z = 1) {
  const lg = Math.log10(Z * Z * RYDBERG / (KB * T)), lu = Math.log10(H * nu / (KB * T));
  if (lg < -4 || lg > 4) throw new RangeError(`gauntFF: ${T} K with Z = ${Z} is outside the tabulated 16 K to 1.6e9 K (Z = 1)`);
  if (lu > 8) throw new RangeError('gauntFF: h nu / kT above 1e8');
  const at = (u: number) => {
    const y = u + 8, i = Math.min(Math.max(Math.floor(y), 0), GFF.length - 2);
    const v = [i - 1, i, i + 1, i + 2].map((k) => row(LOG_G[Math.min(Math.max(k, 0), GFF.length - 1)]!, lg + 4));
    return Math.exp(cubic(v, y - i));
  };
  // Below u = 1e-8 the Gaunt factor is linear in ln u with the classical
  // slope -sqrt(3) / pi (the Coulomb logarithm).
  return lu < -8 ? at(-8) + Math.sqrt(3) / Math.PI * (-8 - lu) * LN10 : at(lu);
}

/** 2^5 pi e^6 / (3 m c^3) sqrt(2 pi / (3 k m)): 6.84e-38 cgs (Rybicki & Lightman 1979 Eq. 5.14b). */
export const FF0 = 32 * Math.PI * QE ** 6 / (3 * ME * C ** 3) * Math.sqrt(2 * Math.PI / (3 * KB * ME));

/** 4 pi j_nu / (n_e n_i), erg cm^3 s^-1 Hz^-1. Non-relativistic: use below kT ~ 50 keV. */
export function freeFreeEmissivity(nu: number, T: number, Z = 1) {
  assertInDomain(nu, 'free-free emissivity');
  const x = H * nu / (KB * T);
  return x > 700 ? 0 : FF0 * Z * Z / Math.sqrt(T) * Math.exp(-x) * gauntFF(nu, T, Z);
}

/** Absorption coefficient / (n_e n_i), cm^5: optical depth is this times the emission measure in cm^-5. */
export function freeFreeOpacity(nu: number, T: number, Z = 1) {
  assertInDomain(nu, 'free-free opacity');
  const x = H * nu / (KB * T);
  // Kirchhoff with the exponentials cancelled analytically, so h nu >> kT does not underflow.
  return x > 1e8 ? 0 : FF0 * Z * Z / Math.sqrt(T) * gauntFF(nu, T, Z) / (4 * Math.PI) * C * C / (2 * H * nu ** 3) * -Math.expm1(-x);
}

/** Intensity of a uniform slab of emission measure em (cm^-5). */
export function freeFreeSlab(nu: number, T: number, em: number) {
  return planck(nu, T) * -Math.expm1(-freeFreeOpacity(nu, T) * em);
}

/** Electron plasma frequency, Hz (8.98 kHz at 1 cm^-3). */
export const plasmaFrequency = (ne: number) => Math.sqrt(ne * QE * QE / (Math.PI * ME));

/**
 * Cold-plasma propagation at electron density ne: the refractive index and
 * the extinction per cm of a wave below the plasma frequency. Such a wave is
 * evanescent, so the medium is black at any astronomical depth: this is what
 * ends the radio view.
 */
export function plasmaPropagation(nu: number, ne: number) {
  assertInDomain(nu, 'plasma propagation');
  const r = (plasmaFrequency(ne) / nu) ** 2;
  return r < 1 ? { index: Math.sqrt(1 - r), cutoffPerCm: 0 }
    : { index: 0, cutoffPerCm: 4 * Math.PI * nu / C * Math.sqrt(r - 1) };
}

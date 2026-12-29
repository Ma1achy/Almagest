import caseB from '../data/case-b.json';
import curves from '../data/filter-curves.json';

// Hydrogen recombination lines and their weight in real filters.
//
// Case B emissivities are Storey & Hummer (1995), baked from VizieR VI/64 by
// tools/nebular/bake_caseb.py. A line is a delta in wavelength, so it enters
// a filter at the throughput where it is observed: T(lambda_rest (1+z)(1+v/c)).

export const C_KMS = 299792.458;
const H_ERG_S = 6.62607015e-27;
const C_UM_S = 2.99792458e14;

type CaseBLine = keyof typeof caseB.lines;
export const CASE_B_LINES = Object.keys(caseB.lines) as CaseBLine[];

/** Rest wavelength (air above 0.2 um), in um. */
export const lineRestUm = (line: CaseBLine) => caseB.lines[line].airUm;

function bilinearLog(table: number[][], te: number, ne: number) {
  const at = (grid: number[], x: number) => {
    const v = Math.min(Math.max(x, grid[0]!), grid[grid.length - 1]!);
    let hi = 1;
    while (hi < grid.length - 1 && grid[hi]! < v) hi++;
    return [hi - 1, hi, (v - grid[hi - 1]!) / (grid[hi]! - grid[hi - 1]!)] as const;
  };
  const [i0, i1, ft] = at(caseB.log10TeK, Math.log10(te));
  const [j0, j1, fn] = at(caseB.log10NeCm3, Math.log10(ne));
  const r0 = table[i0]!, r1 = table[i1]!;
  return 10 ** ((1 - ft) * ((1 - fn) * r0[j0]! + fn * r0[j1]!) + ft * ((1 - fn) * r1[j0]! + fn * r1[j1]!));
}

/** Case B emissivity 4 pi j / (n_e n_p), erg cm^3 s^-1 (log-interpolated, as SH95 recommend). */
export function caseBEmissivity(line: CaseBLine, teK = 1e4, neCm3 = 100) {
  return bilinearLog(caseB.lines[line].log10Emissivity, teK, neCm3);
}

/** Total Case B recombination coefficient, cm^3 s^-1. */
export function alphaB(teK = 1e4, neCm3 = 100) {
  return bilinearLog(caseB.log10AlphaB, teK, neCm3);
}

/**
 * Line luminosity per absorbed ionising photon, erg. In ionisation
 * equilibrium Q = alpha_B n_e n_p V, so L = Q * emissivity / alpha_B.
 * Hα at 10^4 K and 100 cm^-3 is 1.36e-12 erg (Osterbrock & Ferland).
 */
export function caseBPerPhoton(line: CaseBLine, teK = 1e4, neCm3 = 100) {
  return caseBEmissivity(line, teK, neCm3) / alphaB(teK, neCm3);
}

/** Effective recombination coefficient of a line, alpha_eff = j / (n_e n_p h nu). */
export function alphaEff(line: CaseBLine, teK = 1e4, neCm3 = 100) {
  return caseBEmissivity(line, teK, neCm3) / (H_ERG_S * C_UM_S / lineRestUm(line));
}

type Curve = { response: string; lnNorm: number; nuNorm: number; um: number[]; t: number[] };
const BANDS = curves.bands as Record<string, Curve>;

/** Native-resolution throughput of a registered band at an observed wavelength (um). */
export function throughputAt(bandId: string, um: number) {
  const c = BANDS[bandId];
  if (!c) throw new Error('No native curve for ' + bandId);
  const { um: x, t } = c;
  if (um <= x[0]! || um >= x[x.length - 1]!) return 0;
  let lo = 0, hi = x.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (x[mid]! <= um) lo = mid; else hi = mid;
  }
  const u = (um - x[lo]!) / (x[hi]! - x[lo]!);
  return (1 - u) * t[lo]! + u * t[hi]!;
}

/**
 * Weight that turns a line's flux per unit ln(lambda) into the band's mean
 * f_nu. A line of flux F at frequency nu has f_nu = F delta(nu - nu_l); a
 * photon counter averages f_nu over T d ln(lambda), an energy detector over
 * T d nu. With the line expressed as E = F / nu_l (the flux of a top-hat
 * one unit of ln(lambda) wide), both reduce to E times this weight.
 * `restUm` is the rest wavelength, `z` the redshift, `vKms` the line-of-sight velocity.
 */
export function lineFilterWeight(bandId: string, restUm: number, z = 0, vKms = 0) {
  const c = BANDS[bandId];
  if (!c) throw new Error('No native curve for ' + bandId);
  const um = restUm * (1 + z) * (1 + vKms / C_KMS);
  const t = throughputAt(bandId, um);
  return c.response === 'energy' ? t / (um * c.nuNorm) : t / c.lnNorm;
}

/** Photons a band collects from a flat f_nu source, relative between bands of one telescope: the integral of T d ln(lambda). */
export function photonRate(bandId: string) {
  const c = BANDS[bandId];
  if (!c) throw new Error('No native curve for ' + bandId);
  return c.lnNorm;
}

export function hasNativeCurve(bandId: string) {
  return bandId in BANDS;
}

/**
 * Band-mean f_nu of a smooth rest-frame spectrum f(restUm) (per Hz), over the
 * native curve: a photon counter weights by T d ln(lambda), an energy
 * detector by T d nu. Exact for spectra smooth on the curve's sampling.
 */
export function bandMean(bandId: string, f: (restUm: number) => number, z = 0) {
  const c = BANDS[bandId];
  if (!c) throw new Error('No native curve for ' + bandId);
  const { um: x, t } = c;
  const energy = c.response === 'energy';
  const w = (i: number) => t[i]! * f(x[i]! / (1 + z)) / (energy ? x[i]! * x[i]! : x[i]!);
  let sum = 0;
  for (let i = 1; i < x.length; i++) sum += 0.5 * (x[i]! - x[i - 1]!) * (w(i) + w(i - 1));
  return sum / (energy ? c.nuNorm : c.lnNorm);
}

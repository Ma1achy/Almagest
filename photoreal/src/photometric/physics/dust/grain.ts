import table from '../data/grain-optics.json';
import curves from '../data/filter-curves.json';

// The grain model's optics: extinction k(lambda) = C_ext / C_ext(V), single
// scattering albedo and asymmetry g of the Weingartner & Draine (2001) /
// Draine (2003) silicate-graphite-PAH Milky Way mixtures at R_V 3.1, 4.0 and
// 5.5 (baked by tools/nebular/bake_grain_optics.py). Between nodes the
// optics are linear in 1 / R_V; R_V comes from grain growth with density
// (dust/composition.ts rVFromDensity). Every filter, line and film layer
// reads this one curve.

const LOG_LAM = table.lambdaUm.map(Math.log);
const INV_RV = table.rV.map((r) => 1 / r);

function at(rows: number[][], lamUm: number, rV: number) {
  const x = Math.log(Math.min(Math.max(lamUm, table.lambdaUm[0]!), table.lambdaUm[table.lambdaUm.length - 1]!));
  const n = LOG_LAM.length;
  const step = (LOG_LAM[n - 1]! - LOG_LAM[0]!) / (n - 1);
  const i = Math.min(Math.floor((x - LOG_LAM[0]!) / step), n - 2);
  const u = (x - LOG_LAM[i]!) / step;
  const inv = Math.min(Math.max(1 / rV, INV_RV[INV_RV.length - 1]!), INV_RV[0]!);
  let j = 0;
  while (j < INV_RV.length - 2 && inv < INV_RV[j + 1]!) j++;
  const v = (INV_RV[j]! - inv) / (INV_RV[j]! - INV_RV[j + 1]!);
  const row = (r: number[]) => (1 - u) * r[i]! + u * r[i + 1]!;
  return (1 - v) * row(rows[j]!) + v * row(rows[j + 1]!);
}

/** Extinction relative to 0.55 um. */
export const grainK = (lamUm: number, rV = 3.1) => at(table.kRel, lamUm, rV);
export const grainAlbedo = (lamUm: number, rV = 3.1) => at(table.albedo, lamUm, rV);
export const grainG = (lamUm: number, rV = 3.1) => at(table.g, lamUm, rV);

type Curve = { response: string; um: number[]; t: number[] };
const BANDS = curves.bands as Record<string, Curve>;

export interface BandOptics { k: number; albedo: number; g: number }

/**
 * Optics of a filter for a source flat in f_nu, integrated over its native
 * throughput at rest wavelength lambda_obs / (1 + z): k weighted by the
 * detected photons, albedo by the extinction and g by the scattering.
 */
export function bandGrainOptics(bandId: string, redshiftZ = 0, rV = 3.1): BandOptics | null {
  const c = BANDS[bandId];
  if (!c) return null;
  let w = 0, k = 0, s = 0, gs = 0;
  for (let i = 0; i < c.um.length; i++) {
    const obs = c.um[i]!;
    // Trapezoid weight in ln(lambda); photon counters weight f_nu by T dln(lambda),
    // energy detectors by T dnu ~ T dln(lambda) / lambda.
    const lo = c.um[Math.max(i - 1, 0)]!, hi = c.um[Math.min(i + 1, c.um.length - 1)]!;
    const d = 0.5 * Math.log(hi / lo) * c.t[i]! / (c.response === 'energy' ? obs : 1);
    const rest = obs / (1 + redshiftZ);
    const kk = grainK(rest, rV), a = grainAlbedo(rest, rV);
    w += d; k += d * kk; s += d * kk * a; gs += d * kk * a * grainG(rest, rV);
  }
  return w > 0 ? { k: k / w, albedo: s / Math.max(k, 1e-30), g: gs / Math.max(s, 1e-30) } : null;
}

/** Monochromatic optics at a rest wavelength (custom wavelengths, lines). */
export function grainOptics(lamUm: number, rV = 3.1): BandOptics {
  return { k: grainK(lamUm, rV), albedo: grainAlbedo(lamUm, rV), g: grainG(lamUm, rV) };
}

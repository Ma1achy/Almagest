// Light of a star formation history, from the renderer's own star tables, so
// a far dot and a near disc shine with the same stars.
import { FURTHEST_GYR } from './cosmos';
import * as det from '../det';
import sed from '../../generated/default_sed_v2.json';

/** Bands kept for every galaxy, micron. K stands at 2.0 um, Webb's F200W. True filter integrals, but u and z single wavelengths. */
export const BANDS = { fuv: 0.1539, nuv: 0.2316, u: 0.355, g: 0.4686, r: 0.6166, i: 0.748, z: 0.893, k: 1.99 } as const;
export type Band = keyof typeof BANDS;
export const BAND_NAMES = Object.keys(BANDS) as Band[];
export const NB = BAND_NAMES.length;

const grid = sed.grids, waves = sed.scrubber.wavelength_um as number[];
const tabled = grid.log10_age_yr, logZ = grid.log10_z_solar, NT = tabled.length, NZ = logZ.length;
// source: PRIOR, past the table's 14 Gyr each band fades on by the power of age it has kept since 3 Gyr.
const FADING_FROM = tabled.indexOf(9.5), ON = Array.from({ length: 17 }, (_, i) => tabled[NT - 1]! + (det.log10(FURTHEST_GYR * 1e9) - tabled[NT - 1]!) * (i + 1) / 17);
const logAge = [...tabled, ...ON], NA = logAge.length;

function weights(um: number): [number, number] {
  let i = 1;
  while (i < waves.length - 1 && waves[i]! < um) i++;
  return [i, (um - waves[i - 1]!) / (waves[i]! - waves[i - 1]!)];
}
/** Dust curve at each band over its value at 0.55 um. */
const curve = (um: number) => { const [i, f] = weights(um), k = sed.scrubber.k_ext as number[]; return k[i - 1]! * (1 - f) + k[i]! * f; };
export const REDDENING = BAND_NAMES.map(b => curve(BANDS[b]) / curve(0.55));

// CUM[z][age][band]: light today of a steady 1 Msun/yr held for `age`, in
// solar r-band units of F_nu per Msun/yr. Differences give any stepwise history exactly.
const CUM = new Float64Array(NZ * NA * NB);
{
  const at = BAND_NAMES.map(b => weights(BANDS[b]));
  const star = sed.scrubber.star_cont as number[][][], neb = sed.scrubber.star_neb_delta as number[][][];
  const filters = sed.bands as unknown as Record<string, { star_cont_by_z: number[][][]; star_neb_delta_by_z: number[][][] }>;
  const known: Partial<Record<Band, string>> = { fuv: 'galex.fuv', nuv: 'galex.nuv', g: 'sdss.g', r: 'sdss.r', i: 'sdss.i', k: 'jwst.nircam.f200w' };
  const ml = grid.mass_to_light_r_solar as number[][];
  for (let z = 0; z < NZ; z++) for (let b = 0; b < NB; b++) {
    const [i, f] = at[b]!, q = filters[known[BAND_NAMES[b]!] ?? ''];
    const inTable = (a: number) => q ? (q.star_cont_by_z[0]![z]![a]! + q.star_neb_delta_by_z[0]![z]![a]!) / ml[z]![a]! : ((star[z]![a]![i - 1]! + neb[z]![a]![i - 1]!) * (1 - f) + (star[z]![a]![i]! + neb[z]![a]![i]!) * f) / ml[z]![a]!;
    const last = inTable(NT - 1), power = Math.min(0, det.log10(last / inTable(FADING_FROM)) / (tabled[NT - 1]! - tabled[FADING_FROM]!)), one = (a: number) => a < NT ? inTable(a) : last * det.pow(10, power * (logAge[a]! - tabled[NT - 1]!));
    let sum = one(0) * det.pow(10, logAge[0]!);
    CUM[(z * NA) * NB + b] = sum;
    for (let a = 1; a < NA; a++) {
      // log-log trapezium: a power law between table ages
      const y0 = Math.max(1e-30, one(a - 1)), y1 = Math.max(1e-30, one(a)), x0 = det.pow(10, logAge[a - 1]!), x1 = det.pow(10, logAge[a]!);
      const s = det.log(y1 / y0) / det.log(x1 / x0) + 1;
      sum += Math.abs(s) < 1e-6 ? y0 * x0 * det.log(x1 / x0) : (y1 * x1 - y0 * x0) / s;
      CUM[(z * NA + a) * NB + b] = sum;
    }
  }
}

/** Metals of the star table, log over solar. */
export const METALS: readonly number[] = logZ, NM = NZ;
const AGES = logAge.map(x => det.pow(10, x));
/** Light today of a steady 1 Msun/yr begun `yr` ago, at every metal content: NM rows of NB bands. */
export function lightSince(yr: number, out: Float64Array) {
  let a = 0;
  while (a < NA - 2 && AGES[a + 1]! < yr) a++;
  const young = yr < AGES[0]!, f = young ? 0 : Math.min(1, (yr - AGES[a]!) / (AGES[a + 1]! - AGES[a]!)), u = young ? Math.max(0, yr) / AGES[0]! : 1 - f;
  for (let z = 0, o = 0; z < NZ; z++) for (let b = 0, p = (z * NA + a) * NB; b < NB; b++, p++, o++) out[o] = u * CUM[p]! + f * CUM[p + NB]!;
}

const lo = new Float64Array(NB), hi = new Float64Array(NB);
function cumulative(yr: number, zi: number, zf: number, out: Float64Array) {
  if (yr <= 0) { out.fill(0); return; }
  const x = det.log10(yr);
  let a = 0;
  while (a < NA - 2 && logAge[a + 1]! < x) a++;
  // younger than the table: steady growth; between ages: linear in time
  const t0 = det.pow(10, logAge[a]!), f = x < logAge[0]! ? 0 : Math.min(1, (yr - t0) / (det.pow(10, logAge[a + 1]!) - t0));
  const scale = x < logAge[0]! ? yr / t0 : 1, p = (zi * NA + a) * NB, q = p + NA * NB;
  for (let b = 0; b < NB; b++) out[b] = scale * ((1 - zf) * (CUM[p + b]! * (1 - f) + CUM[p + NB + b]! * f) + zf * (CUM[q + b]! * (1 - f) + CUM[q + NB + b]! * f));
}
/** Add the light of `rate` Msun/yr held between two ages (yr, young first) at metals [Fe/H]. */
export function addLight(rate: number, young: number, old: number, metals: number, out: Float64Array) {
  if (!(rate > 0) || old <= young) return;
  const m = Math.max(logZ[0]!, Math.min(logZ[NZ - 1]!, metals));
  let z = 0;
  while (z < NZ - 2 && logZ[z + 1]! < m) z++;
  const f = (m - logZ[z]!) / (logZ[z + 1]! - logZ[z]!);
  cumulative(young, z, f, lo);
  cumulative(old, z, f, hi);
  for (let b = 0; b < NB; b++) out[b]! += rate * (hi[b]! - lo[b]!);
}

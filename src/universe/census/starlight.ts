import { FURTHEST_GYR } from '../time/limit';
import * as det from '../../core/math/det';
import table from '../../generated/starlight.gen.json';
import { BAND_COUNT } from './bands';

export * from './bands';

// source: tools/build/starlight, the light of a solar mass of stars at each metal content, age and band of the library that the galaxies are drawn with
const { log10AgeYr: tabled, log10ZSolar: logZ, perMsun } = table, NT = tabled.length, NZ = logZ.length;
// source: PRIOR, past the table's 14 Gyr each band fades on by the power of age it has kept since 3 Gyr.
const FADING_FROM = tabled.indexOf(9.5), ON = Array.from({ length: 17 }, (_, i) => tabled[NT - 1]! + (det.log10(FURTHEST_GYR * 1e9) - tabled[NT - 1]!) * (i + 1) / 17);
const logAge = [...tabled, ...ON], NA = logAge.length;

export const REDDENING: readonly number[] = table.reddening;

const CUM = new Float64Array(NZ * NA * BAND_COUNT);
{
  for (let z = 0; z < NZ; z++) for (let b = 0; b < BAND_COUNT; b++) {
    const inTable = (a: number) => perMsun[z]![a]![b]!;
    const last = inTable(NT - 1), power = Math.min(0, det.log10(last / inTable(FADING_FROM)) / (tabled[NT - 1]! - tabled[FADING_FROM]!)), one = (a: number) => a < NT ? inTable(a) : last * det.pow10(power * (logAge[a]! - tabled[NT - 1]!));
    let sum = one(0) * det.pow10(logAge[0]!);
    CUM[(z * NA) * BAND_COUNT + b] = sum;
    for (let a = 1; a < NA; a++) {
      const y0 = Math.max(1e-30, one(a - 1)), y1 = Math.max(1e-30, one(a)), x0 = det.pow10(logAge[a - 1]!), x1 = det.pow10(logAge[a]!);
      const s = det.log(y1 / y0) / det.log(x1 / x0) + 1;
      sum += Math.abs(s) < 1e-6 ? y0 * x0 * det.log(x1 / x0) : (y1 * x1 - y0 * x0) / s;
      CUM[(z * NA + a) * BAND_COUNT + b] = sum;
    }
  }
}

export const METALS: readonly number[] = logZ, METALLICITY_COUNT = NZ;
const AGES = logAge.map(x => det.pow10(x));
/** Light today of a steady 1 Msun/yr begun `yr` ago, at every metal content: NM rows of NB bands. */
export function lightSince(yr: number, out: Float64Array) {
  let a = 0;
  while (a < NA - 2 && AGES[a + 1]! < yr) a++;
  const young = yr < AGES[0]!, f = young ? 0 : Math.min(1, (yr - AGES[a]!) / (AGES[a + 1]! - AGES[a]!)), u = young ? Math.max(0, yr) / AGES[0]! : 1 - f;
  for (let z = 0, o = 0; z < NZ; z++) for (let b = 0, p = (z * NA + a) * BAND_COUNT; b < BAND_COUNT; b++, p++, o++) out[o] = u * CUM[p]! + f * CUM[p + BAND_COUNT]!;
}

const lo = new Float64Array(BAND_COUNT), hi = new Float64Array(BAND_COUNT);
function cumulative(yr: number, zi: number, zf: number, out: Float64Array) {
  if (yr <= 0) { out.fill(0); return; }
  const x = det.log10(yr);
  let a = 0;
  while (a < NA - 2 && logAge[a + 1]! < x) a++;
  const t0 = det.pow10(logAge[a]!), f = x < logAge[0]! ? 0 : Math.min(1, (yr - t0) / (det.pow10(logAge[a + 1]!) - t0));
  const scale = x < logAge[0]! ? yr / t0 : 1, p = (zi * NA + a) * BAND_COUNT, q = p + NA * BAND_COUNT;
  for (let b = 0; b < BAND_COUNT; b++) out[b] = scale * ((1 - zf) * (CUM[p + b]! * (1 - f) + CUM[p + BAND_COUNT + b]! * f) + zf * (CUM[q + b]! * (1 - f) + CUM[q + BAND_COUNT + b]! * f));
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
  for (let b = 0; b < BAND_COUNT; b++) out[b]! += rate * (hi[b]! - lo[b]!);
}

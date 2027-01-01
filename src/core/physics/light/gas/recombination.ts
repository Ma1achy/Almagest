import * as det from '../../../math/det';
import { lightSpeedKmS, lightSpeedUmS, planckErgS } from '../../constants';
import { broken } from '../../../result';
import caseB from './case-b.json';
import { NATIVE_CURVES as BANDS } from '../filters/cones';

// Case B emissivities are Storey & Hummer (1995), baked from VizieR VI/64 by
// tools/build/nebular/bake_caseb.py. A line is a delta in wavelength, so it enters
// a filter at the throughput where it is observed: T(lambda_rest (1+z)(1+v/c)).

export const C_KMS = lightSpeedKmS;
const H_ERG_S = planckErgS;
const C_UM_S = lightSpeedUmS;

type CaseBLine = keyof typeof caseB.lines;
export const CASE_B_LINES = Object.keys(caseB.lines) as CaseBLine[];

export const lineRestUm = (line: CaseBLine) => caseB.lines[line].airUm;

function bilinearLog(table: number[][], te: number, ne: number) {
  const at = (grid: number[], x: number) => {
    const v = Math.min(Math.max(x, grid[0]!), grid[grid.length - 1]!);
    let hi = 1;
    while (hi < grid.length - 1 && grid[hi]! < v) hi++;
    return [hi - 1, hi, (v - grid[hi - 1]!) / (grid[hi]! - grid[hi - 1]!)] as const;
  };
  const [i0, i1, ft] = at(caseB.log10TeK, det.log10(te));
  const [j0, j1, fn] = at(caseB.log10NeCm3, det.log10(ne));
  const r0 = table[i0]!, r1 = table[i1]!;
  return det.pow10(((1 - ft) * ((1 - fn) * r0[j0]! + fn * r0[j1]!) + ft * ((1 - fn) * r1[j0]! + fn * r1[j1]!)));
}

// source: SH95 Case B emissivity 4πj/(nₑ nₚ), log interpolation.
export function caseBEmissivity(line: CaseBLine, teK = 1e4, neCm3 = 100) {
  return bilinearLog(caseB.lines[line].log10Emissivity, teK, neCm3);
}

export function alphaB(teK = 1e4, neCm3 = 100) {
  return bilinearLog(caseB.log10AlphaB, teK, neCm3);
}

// source: Osterbrock & Ferland (erg per absorbed photon)
export function caseBPerPhoton(line: CaseBLine, teK = 1e4, neCm3 = 100) {
  return caseBEmissivity(line, teK, neCm3) / alphaB(teK, neCm3);
}

export function alphaEff(line: CaseBLine, teK = 1e4, neCm3 = 100) {
  return caseBEmissivity(line, teK, neCm3) / (H_ERG_S * C_UM_S / lineRestUm(line));
}

export function throughputAt(bandId: string, um: number) {
  const c = BANDS[bandId];
  if (!c) broken('No native curve for ' + bandId);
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

export function lineFilterWeight(bandId: string, restUm: number, z = 0, vKms = 0) {
  const c = BANDS[bandId];
  if (!c) broken('No native curve for ' + bandId);
  const um = restUm * (1 + z) * (1 + vKms / C_KMS);
  const t = throughputAt(bandId, um) * (c.ha && um > .6545 && um < .659 ? c.ha : 1);
  return c.response === 'energy' ? t / (um * c.nuNorm) : t / c.lnNorm;
}

export function hasNativeCurve(bandId: string) {
  return bandId in BANDS;
}

export function bandMean(bandId: string, f: (restUm: number) => number, z = 0) {
  const c = BANDS[bandId];
  if (!c) broken('No native curve for ' + bandId);
  const { um: x, t } = c;
  const energy = c.response === 'energy';
  const w = (i: number) => t[i]! * f(x[i]! / (1 + z)) / (energy ? x[i]! * x[i]! : x[i]!);
  let sum = 0;
  for (let i = 1; i < x.length; i++) sum += 0.5 * (x[i]! - x[i - 1]!) * (w(i) + w(i - 1));
  return sum / (energy ? c.nuNorm : c.lnNorm);
}

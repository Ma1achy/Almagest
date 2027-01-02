import * as det from '../../../../core/math/det';
import { lightSpeedUmS } from '../../../../core/physics/constants';
import { broken } from '../../../../core/result';
import {
  attenuationKLambda,
  integratedBlend,
  bandGridWeights,
  LYMAN_LIMIT_UM,
  raw,
  scrubberWeights,
  SED_TABLE,
  weightedGrid,
  type BakedBandEntry,
} from './emission/stellar-spectra';
import { bandGrainOptics, type BandOptics } from '../../../../core/physics/light/dust/grain';
import { lineFilterWeight } from '../../../../core/physics/light/gas/recombination';
import { channelTransport, type Passband } from '../physics/spectrum/band';
import { TAU_V_PER_H, umOfNu } from '../../../../core/physics/light/spectrum/domain';
import { channelNote, type ChannelNote, channelBand, inTable, longWave } from '../physics/spectrum/passband';
import { type BandObservation, bands } from './observation';
import { RED_GLOW_SED } from './emission/red-glow';
import { NEB_MAX_LOG_AGE, HA_E, nebularContinuum, lineShares, type NebularGroup, inGroup } from './emission/nebular';

let nebularGroup: NebularGroup = null;
let studyLines: readonly (readonly [number, number])[] | null = null;

export function withNebularGroup<T>(group: NebularGroup, read: () => T): T {
  nebularGroup = group;
  try { return read(); } finally { nebularGroup = null; }
}

export function withStudyLines(lines: NonNullable<typeof studyLines>, read: () => void): void {
  studyLines = lines;
  try { read(); } finally { studyLines = null; }
}

export function channelNotes(obs: BandObservation): (ChannelNote | null)[] {
  return [0, 1, 2].map((c) => { const b = customBand(obs, c); return b && channelNote(b, obs.redshiftZ); });
}

// source: HST__ACS_WFC.F658N.csv
export function displayLine(band: string, z: number) {
  if (band !== 'hst.acs.f658n') return interpBandZ(band, z).sn;
  if (studyLines) return nebularTable(um => um > .6525 && um < .6625 ? .433927 / .0050488 : 0, new Float64Array(0));
  return integratedBlend(.433927 / .0050488);
}

function nebularTable(lineWeight: (restUm: number) => number, contWeights: Float64Array) {
  if (studyLines) { const sum = studyLines.reduce((s, [um, share]) => s + share * lineWeight(um), 0); return lineShares().map((row, iz) => row.map((_, ia) => (HA_E[iz]?.[ia] ?? 0) * sum)); }
  const weights = new Map<number, number>();
  const weightAt = (um: number) => {
    let weight = weights.get(um);
    if (weight === undefined) weights.set(um, weight = lineWeight(um));
    return weight;
  };
  return lineShares().map((row, iz) => row.map((lines, ia) => {
    let cont = 0;
    const spec = nebularContinuum()[iz]![ia]!;
    for (let l = 0; l < contWeights.length; l++) cont += spec[l]! * contWeights[l]!;
    let line = 0;
    lines.forEach(([um, share], i) => { if (!nebularGroup || inGroup[i] === nebularGroup) line += share * weightAt(um); });
    return (!nebularGroup && raw.grids.log10_age_yr[ia]! <= NEB_MAX_LOG_AGE ? cont : 0) + (HA_E[iz]?.[ia] ?? 0) * line;
  }));
}

export function gridLineWeight(w: Float64Array) {
  const grid = SED_TABLE.scrubber.wavelength_um;
  return (restUm: number) => {
    let i = 1;
    while (i < grid.length - 1 && grid[i]! < restUm) i++;
    const lo = Math.sqrt(grid[i - 1]! * grid[i]!);
    const k = restUm < lo ? i - 1 : i;
    const dln = det.log(grid[Math.min(k + 1, grid.length - 1)]! / grid[Math.max(k - 1, 0)]!) / 2;
    return (w[k] ?? 0) / dln;
  };
}

export function interpBandZ(
  bandId: string,
  redshiftZ: number,
  fspsOnly = false,
): { sc: number[][]; sn: number[][]; dd: number[][]; dp: number[][]; glow: number; kExt: number } {
  const band = bands.get(bandId);
  if (!band) broken('Unknown filter ' + bandId);
  if (fspsOnly && raw.bands[bandId]) return bakedBandZ(raw.bands[bandId]!, redshiftZ);
  const w = bandGridWeights(band, redshiftZ);
  return integrateSed(w, bandGrainOptics(bandId, redshiftZ)?.k ??
    band.weights.reduce((k, [i, weight]) => k + weight * attenuationKLambda(SED_TABLE.scrubber.wavelength_um[i]! / (1 + redshiftZ)), 0),
  fspsOnly ? undefined : um => lineFilterWeight(bandId, um, redshiftZ));
}

function bakedBandZ(b: BakedBandEntry, redshiftZ: number) {
  const zg = SED_TABLE.grids.redshift_z;
  const z = Math.min(Math.max(redshiftZ, zg[0]!), zg.at(-1)!);
  let hi = 1;
  while (hi < zg.length - 1 && zg[hi]! < z) hi++;
  const lo = hi - 1, t = (z - zg[lo]!) / Math.max(zg[hi]! - zg[lo]!, 1e-8);
  const mix = (q: number[][][]) => q[lo]!.map((row, i) => row.map((v, j) => (1 - t) * v + t * (q[hi]![i]?.[j] ?? v)));
  return { sc: mix(b.star_cont_by_z), sn: mix(b.star_neb_delta_by_z), dd: mix(b.dust_diff_by_z), dp: mix(b.dust_pdr_by_z), glow: 0,
    kExt: (1 - t) * b.k_ext_by_z[lo]! + t * b.k_ext_by_z[hi]! };
}

export function scrubberBandTables(
  lamObsUm: number,
  redshiftZ: number,
  relBandwidth = 0.14,
): { sc: number[][]; sn: number[][]; dd: number[][]; dp: number[][]; glow: number; kExt: number } {
  return integrateSed(scrubberWeights(lamObsUm, redshiftZ, relBandwidth), attenuationKLambda(lamObsUm / (1 + redshiftZ)));
}

export function customBand(obs: BandObservation, c: number): Passband | null {
  if (obs.surveyPreset !== 'custom_lambda') return null;
  const b = channelBand(obs.bandWavelengthsUm[c]!, obs.bandWidths?.[c]);
  return { nu: b.nu.map((nu) => nu * (1 + obs.redshiftZ)), weight: b.weight };
}
export const tableBand = (obs: BandObservation, b: Passband, c: number) => obs.bandWidths?.[c] == null && inTable(b);

export function channelExtinction(b: Passband): BandOptics {
  const t = channelTransport(b), gas = t.gas.atomic / TAU_V_PER_H, k = t.dust.k + gas;
  return { k, albedo: k > 0 ? t.dust.k * t.dust.albedo / k : 0, g: t.dust.g };
}

function anyBandTables(b: Passband): { sc: number[][]; sn: number[][]; dd: number[][]; dp: number[][]; glow: number; kExt: number } {
  const grid = SED_TABLE.scrubber.wavelength_um, last = grid.length - 1, logU = SED_TABLE.grids.log10_u_min;
  const w = new Float64Array(grid.length);
  const tail = { star: 0, neb: 0, dust: logU.map(() => 0), spin: logU.map(() => 0) };
  const total = b.weight.reduce((x, y) => x + y, 0);
  b.nu.forEach((nu, i) => {
    const um = umOfNu(nu), q = b.weight[i]! / total;
    if (um < LYMAN_LIMIT_UM) return;
    if (um > grid[last]!) {
      const l = longWave(nu, logU);
      tail.star += q * l.star; tail.neb += q * l.neb;
      logU.forEach((_, u) => { tail.dust[u]! += q * l.dust[u]!; tail.spin[u]! += q * l.spin[u]! / SED_TABLE.units.lum_1e6_lsun_r_to_nmgy_mpc2; });
      return;
    }
    const x = Math.min(Math.max(det.log(um / grid[0]!) / det.log(grid[last]! / grid[0]!) * last, 0), last - 1e-9), j = Math.floor(x);
    w[j]! += q * (1 - (x - j)); w[j + 1]! += q * (x - j);
  });
  const dot = (v: number[]) => { let s = 0; for (let l = 0; l <= last; l++) s += w[l]! * v[l]!; return s; };
  const s = SED_TABLE.scrubber, edge = b.nu.length > 1 ? det.log(b.nu[b.nu.length - 1]! / b.nu[0]!) / (b.nu.length - 1) / 2 : 0;
  const lo = b.nu[0]! * det.exp(-Math.abs(edge)), hi = b.nu[b.nu.length - 1]! * det.exp(Math.abs(edge)), dln = Math.abs(det.log(hi / lo));
  const inside = (um: number) => { const nu = lightSpeedUmS / um; return dln > 0 && nu >= Math.min(lo, hi) && nu < Math.max(lo, hi); };
  const neb = nebularTable((um) => {
    if (!inside(um)) return 0;
    let k = 0;
    while (k < b.nu.length - 1 && Math.abs(det.log(b.nu[k + 1]! * um / lightSpeedUmS)) <= Math.abs(det.log(b.nu[k]! * um / lightSpeedUmS))) k++;
    return b.weight[k]! / total / (dln / b.nu.length);
  }, w);
  const dust = (t: number[][][]) => t.map((row) => row.map((v, u) => dot(v) + v[last]! * tail.dust[u]! + tail.spin[u]!));
  return {
    sc: s.star_cont.map((row) => row.map((v) => dot(v) + v[last]! * tail.star)),
    sn: neb.map((row, z) => row.map((v, a) => v + (raw.grids.log10_age_yr[a]! <= NEB_MAX_LOG_AGE ? nebularContinuum()[z]![a]![last]! * tail.neb : 0))),
    dd: dust(s.dust_diff), dp: dust(s.dust_pdr), glow: dot(RED_GLOW_SED),
    kExt: channelExtinction(b).k,
  };
}

export function customTables(obs: BandObservation, c: number) {
  const b = customBand(obs, c);
  return b && !tableBand(obs, b, c) ? anyBandTables(b) : scrubberBandTables(obs.bandWavelengthsUm[c] ?? 0.55, obs.redshiftZ);
}

export function integrateSed(w: Float64Array, kExt: number, lineWeight: (restUm: number) => number = gridLineWeight(w)) {
  const dot3 = (cube: number[][][]) => weightedGrid(w, cube);
  return {
    sc: dot3(SED_TABLE.scrubber.star_cont),
    sn: nebularTable(lineWeight, w),
    dd: dot3(SED_TABLE.scrubber.dust_diff),
    dp: dot3(SED_TABLE.scrubber.dust_pdr),
    glow: RED_GLOW_SED.reduce((t, v, l) => t + v * (w[l] ?? 0), 0),
    kExt,
  };
}

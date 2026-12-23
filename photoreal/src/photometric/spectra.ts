import {
  BAND_LUT_HEADER_VEC4S,
  BAND_LUT_N_Z,
  BAND_LUT_N_AGE,
  BAND_LUT_N_STAR,
  BAND_LUT_N_QPAH,
  BAND_LUT_N_UMIN,
  BAND_LUT_N_DUST,
  BAND_LUT_TOTAL_VEC4S,
  LUT_AGE,
  LUT_QPAH,
  LUT_UMIN,
  LUT_FLUX,
  REGISTERED_BANDS,
  SURVEY_PRESETS,
} from './generated/config';
export {
  BAND_LUT_HEADER_VEC4S,
  BAND_LUT_N_Z,
  BAND_LUT_N_AGE,
  BAND_LUT_N_STAR,
  BAND_LUT_N_QPAH,
  BAND_LUT_N_UMIN,
  BAND_LUT_N_DUST,
  BAND_LUT_TOTAL_VEC4S,
  REGISTERED_BANDS,
  SURVEY_PRESETS,
} from './generated/config';
import { filmDevice, layerBasis } from './film/device';
import mastar from './mastar.json';
import sedTableRaw from './default_sed_v2.json';
import type { DiffractionSpikeMode, ObsState, SurveyPresetId } from './types';
import { caseBPerPhoton, lineRestUm } from './physics/gas/lines';
import { bandGrainOptics, grainK, grainOptics, type BandOptics } from './physics/dust/grain';
import { NEBULAR_LINES, continuumOverHa, nebularLines, nebularRestUm, stromgrenLogU } from './physics/gas/nebula';
import { lineFilterWeight } from './physics/gas/lines';
import { coneBands } from './physics/cones';
import { params as gasParams } from './physics/data/params';

interface BakedBandEntry {
  svo_filter_id: string;
  effective_wavelength_um: number;
  detector_type: string;
  k_ext_by_z: number[];
  star_cont_by_z: number[][][];
  star_neb_delta_by_z: number[][][];
  dust_diff_by_z: number[][][];
  dust_pdr_by_z: number[][][];
}

interface SedTableV2 {
  schema_version: string;
  units: {
    lum_1e6_lsun_r_to_nmgy_mpc2: number;
    lum_1e6_lsun_bol_to_nmgy_mpc2: number;
  };
  grids: {
    redshift_z: number[];
    log10_z_solar: number[];
    log10_age_yr: number[];
    q_pah: number[];
    log10_u_min: number[];
    bol_uv_nir_per_lr_cont: number[][];
    bol_uv_nir_per_lr_neb: number[][];
  };
  bands: Record<string, BakedBandEntry>;
  scrubber: {
    wavelength_um: number[];
    k_ext: number[];
    star_cont: number[][][];
    star_neb_delta: number[][][];
    dust_diff: number[][][];
    dust_pdr: number[][][];
  };
}

const bands = new Map([...REGISTERED_BANDS, ...coneBands(sedTableRaw.scrubber.wavelength_um)].map(b => [b.id, b as RegisteredBandInfo]));
// MaStar red-optical extension, matched in intrinsic SDSS g/r at
// fixed age. See tools/phase0/mastar.py and public/mastar.txt.
const raw: SedTableV2 = sedTableRaw;
const wavelengths = raw.scrubber.wavelength_um;

const bol = raw.grids.bol_uv_nir_per_lr_cont.map(row => row.slice());
// Integrate the removed Lnu dnu in solar bolometric units per solar r.
// The scrubber samples are averages in equal log wavelength bins.
const solarLnu = 4 * Math.PI * (3.085678e19 ** 2) * 3.631e-20 * 10 ** (-.4 * 4.65);
const dLog = Math.log(wavelengths[1]! / wavelengths[0]!);
const star_cont = raw.scrubber.star_cont.map((row, z) => row.map((spec, a) =>
  spec.map((flux, i) => {
    const um = wavelengths[i]!;
    const red = mastar.flux[z]![a - mastar.firstAge];
    const k = i - mastar.firstBin;
    if (!red || k < 0 || k >= red.length) return flux;
    // Crossfade over the edge bins of the common spectral coverage.
    const mix = Math.min(1, (k + 1) / 2, (red.length - k) / 2);
    const removed = mix * (flux - red[k]!);
    bol[z]![a]! -= removed * solarLnu * 2.997925e14 * dLog / (um * 3.828e33);
    return flux - removed;
  })));
const SED_TABLE = {
  ...raw,
  grids: { ...raw.grids, bol_uv_nir_per_lr_cont: bol },
  scrubber: { ...raw.scrubber, star_cont },
};

const nativeProfiles = new Map(Object.values(SED_TABLE.bands).map(b => [b.svo_filter_id, b]));

type BuiltinSurveyId = Exclude<SurveyPresetId, 'custom_lambda' | 'custom_bands'>;

export interface SurveyBandMixTerm {
  bandId: string;
  weight: number;
  /** If true, only adds the continuum-subtracted nebular line excess (`sn`) of this band. */
  nebularDeltaOnly?: boolean;
}

export interface SurveyPresetConfig {
  id: BuiltinSurveyId;
  camera: import('./generated/config').PhysicalCameraPresetId;
  bandCameras?: Record<string, import('./generated/config').PhysicalCameraPresetId>;
  stretch?: 'sdss_rgb';
  stackCount?: number;
  recipe?: string;
  halphaBandId?: string;
  label: string;
  /** Canonical primary registry band IDs ordered [R=long, G=mid, B=short] (used directly in linear forward-model mode). */
  bandIds: [string, string, string];
  bandLabels: [string, string, string];
  wavelengthsUm: [number, number, number];
  displayPsfSigmaPx: number;
  /** Presentation-only white-balance weights [w_R, w_G, w_B] (ignored in canonical linear mode). */
  displayWeightsRgb: [number, number, number];
  displayGain: number;
  /** Lupton et al. (2004) asinh dynamic-range softening parameter Q for this survey's contrast regime. */
  luptonQ: number;
  /** Authentic instrument aperture diffraction spike geometry for this telescope. */
  defaultSpikeMode: DiffractionSpikeMode;
  /** Optional rest-frame ACS F658N continuum-subtracted H-alpha line weight blended into R/G/B. */
  halphaNarrowbandWeight?: number;
  /**
   * Optional presentation-mode linear multi-band RGB channel mixing matrix (e.g. 5-band PHANGS-JWST
   * NIRCam+MIRI, six-band Roman WFI, or two-band GALEX synthetic green).
   * Supplementary layers retain their own PSFs.
   */
  channelMix?: [SurveyBandMixTerm[], SurveyBandMixTerm[], SurveyBandMixTerm[]];
  description: string;
  /** Effective sky-noise footprint of one native pixel in the coadd (1 = no resampling correlation). */
  noiseFootprint?: number;
}

export interface RegisteredBandInfo {
  id: string;
  svoFilterId: string;
  effectiveWavelengthUm: number;
  psfFwhmArcsec?: number;
  qe?: number;
  gainEPerAdu?: number;
  cruciform?: number;
  psfWavelengthsUm?: readonly number[];
  pivotWavelengthUm: number;
  instrument: string;
  throughputKind: string;
  response: 'energy' | 'photon';
  weights: [number, number][];
  zeroPoint: number | null;
  skyMagArcsec2?: number;
  darkCurrentEPerSec?: number;
}

/**
 * Resolve exact effective observed wavelengths [lam0, lam1, lam2] (in um) for the active 3 channels.
 * Whenever `obs.surveyPreset !== 'custom_lambda'` and `obs.bandIds[c]` is a registered filter, returns
 * that filter's exact SVO effective wavelength so sky/star/dust shaders match `bandIds` in linear readback.
 */
export function resolveBandWavelengthsUm(obs: ObsState): [number, number, number] {
  if (obs.surveyPreset === 'custom_lambda') {
    return [
      obs.bandWavelengthsUm[0] ?? 0.75,
      obs.bandWavelengthsUm[1] ?? 0.55,
      obs.bandWavelengthsUm[2] ?? 0.44,
    ];
  }
  const isDisplay = obs.presentMode === 1;
  const preset =
    obs.surveyPreset !== 'custom_bands' ? SURVEY_PRESETS[obs.surveyPreset] : null;
  if (isDisplay && preset && !obs.exposureProgram) {
    return [...preset.wavelengthsUm] as [number, number, number];
  }
  const out: [number, number, number] = [0.75, 0.55, 0.44];
  const fallbacks = [0.75, 0.55, 0.44] as const;
  for (let c = 0; c < 3; c++) {
    const bid = obs.bandIds[c] ?? '';
    const entry = bands.get(bid);
    out[c] = entry ? entry.effectiveWavelengthUm : (obs.bandWavelengthsUm[c] ?? fallbacks[c]!);
  }
  return out;
}


/**
 * Extinction k(lambda) = A_lambda / A_V of the grain model (physics/dust/grain.ts,
 * WD01/D03 silicate-graphite-PAH) at rest wavelength lamUm.
 */
export function attenuationKLambda(lamUm: number, rV = 3.1): number {
  return grainK(lamUm, rV);
}

/**
 * Grain optics per transport channel: over the filter's throughput when the
 * channel is one registered filter, else at the given rest wavelengths.
 */
export function channelGrainOptics(obs: ObsState, restUm: readonly [number, number, number]): [BandOptics, BandOptics, BandOptics] {
  const preset = obs.surveyPreset !== 'custom_lambda' && obs.surveyPreset !== 'custom_bands' ? SURVEY_PRESETS[obs.surveyPreset] : null;
  const mixed = obs.presentMode === 1 && !!preset?.channelMix;
  return restUm.map((lam, c) => {
    const id = obs.bandIds[c] ?? '';
    const band = !mixed && obs.surveyPreset !== 'custom_lambda' && bands.has(id) ? bandGrainOptics(id, bandRedshift(obs)) : null;
    return band ?? grainOptics(lam);
  }) as [BandOptics, BandOptics, BandOptics];
}

/**
 * Redshift at which the light of the scene's own galaxies meets the bands. A
 * developed look may show them at rest with the viewer. It is constant for a
 * scene, so colours never shift in flight. Flux, scale, neighbours and the
 * deep field keep the true redshift, as does every instrument.
 */
export function bandRedshift(obs: Pick<ObsState, 'look' | 'showAtRest' | 'redshiftZ'>): number {
  return obs.look && obs.showAtRest ? 0 : obs.redshiftZ;
}

export function observedFluxScale(distanceMpc: number, redshiftZ: number): number {
  const d2 = Math.max(distanceMpc * distanceMpc, 1e-12);
  return ((1.0 + redshiftZ) * SED_TABLE.units.lum_1e6_lsun_r_to_nmgy_mpc2) / d2;
}

// Nebular emission of the ionised gas, per unit of a record's line light.
// Hα is the Case-B line the record's ionising rate gives (nebularFraction
// normalises line light to it); the other lines follow from the region's
// physical state (physics/gas/nebula.ts: Byler+17 metal lines at the gas-phase
// abundances, Case-B hydrogen at T_e). Each line enters a filter at its
// observed wavelength. The nebular continuum stays the SSP table's smooth part.
// Records carry no ionisation parameter yet: the table uses the Strömgren U
// of a typical rendered region (Q = 1e50 s^-1, n = 10 cm^-3).
const NEB_LOG_U = stromgrenLogU(1e50, 10);
// FSPS adds nebular emission up to 2e7 yr.
const NEB_MAX_LOG_AGE = Math.log10(2e7);
const HA_E = (() => {
  const grid = raw.scrubber.wavelength_um;
  const i = grid.findIndex(x => x >= .65);
  const width = .5 * Math.log(grid[i + 1]! / grid[i - 1]!);
  return raw.scrubber.star_neb_delta.map(row => row.map(v => width * Math.max(0, v[i]! - .5 * (v[i - 1]! + v[i + 1]!))));
})();
// Nebular continuum of the same regions (Byler+17 CLOUDY), tied to the
// record's Hα: L_nu = (L_nu / L_Hα) * L_Hα, in table units per Hα line flux.
const NEB_CONT = raw.grids.log10_z_solar.map((logZ, iz) => raw.grids.log10_age_yr.map((age, ia) => {
  const ha = (HA_E[iz]?.[ia] ?? 0) * 2.99792458e14 / lineRestUm('Ha');
  return continuumOverHa(gasParams.solarOH + logZ, 10 ** age).map(v => v * ha);
}));
const LINE_SHARE = raw.grids.log10_z_solar.map(logZ => raw.grids.log10_age_yr.map(age => {
  const l = nebularLines({ q: 1, log10U: NEB_LOG_U, oh: gasParams.solarOH + logZ, ageYr: 10 ** age, neCm3: 10 });
  // E_l / E_Hα = (L_l lambda_l) / (L_Hα lambda_Hα).
  return NEBULAR_LINES.map(name => [nebularRestUm(name), l[name] * nebularRestUm(name) / (l.Ha * nebularRestUm('Ha'))] as const);
}));

// Lines by the ion they come from; everything else is hydrogen-like.
const LINE_GROUPS = { high: /^(OIII|NeIII|HeI)/, nitrogen: /^NII\d/, sulphur: /^(OII|OI|SII)\d/ };
type LineGroup = keyof typeof LINE_GROUPS;
const inGroup = NEBULAR_LINES.map(n => (Object.keys(LINE_GROUPS) as LineGroup[]).find(g => LINE_GROUPS[g].test(n)) ?? null);
/** Set only inside nebulaRows: the one group of lines nebularTable counts, or none of them (null: all, with the continuum). */
let onlyGroup: LineGroup | 'none' | null = null;

/** Rows of nebulaRows, as the march's l_nebula reads them. */
export const NEBULA_ROWS = 5;
export const NEBULA_LOG_AGE = 6.3;
/**
 * Band light per 1e6 Lsun r of young gas at log age 6.3 and solar metals, four floats a row: the high-ion lines, hydrogen
 * with the nebular continuum, [N II], [S II] with [O I] and [O II], then the stars. The gas rows add up to the table the
 * packets use.
 */
export function nebulaRows(obs: ObsState): Float32Array {
  const rowOf = (group: typeof onlyGroup) => {
    onlyGroup = group;
    try { return youngLight(compileBandLut(obs).lut); } finally { onlyGroup = null; }
  };
  const all = rowOf(null), none = rowOf('none').gas, parts = (['high', 'nitrogen', 'sulphur'] as const).map(g => rowOf(g).gas.map((x, c) => x - none[c]!));
  const mid = all.gas.map((x, c) => x - parts.reduce((s, p) => s + p[c]!, 0));
  return Float32Array.from([parts[0]!, mid, parts[1]!, parts[2]!, all.stars].flatMap(r => [...r, 0]));
}
/** The same rows where a filter layer's own table has no split by ion: all its line light counts as hydrogen's. */
export function plainNebulaRows(lut: Float32Array): Float32Array {
  const { gas, stars } = youngLight(lut), out = new Float32Array(4 * NEBULA_ROWS);
  out.set(gas, 4); out.set(stars, 16);
  return out;
}
/** Energy in each group's lines over H-alpha, in the state the rows stand for; [O II] 3727 is left out, a camera does not see it. */
export function nebulaGroupRatio(): Record<LineGroup, number> {
  const iz = raw.grids.log10_z_solar.reduce((b, z, i, a) => Math.abs(z) < Math.abs(a[b]!) ? i : b, 0);
  const ia = raw.grids.log10_age_yr.reduce((b, t, i, a) => Math.abs(t - NEBULA_LOG_AGE) < Math.abs(a[b]! - NEBULA_LOG_AGE) ? i : b, 0);
  const sum = (g: LineGroup) => LINE_SHARE[iz]![ia]!.reduce((s, [um, share], i) => s + (inGroup[i] === g && (g !== 'sulphur' || um > 0.5) ? share : 0), 0);
  return { high: sum('high'), nitrogen: sum('nitrogen'), sulphur: sum('sulphur') };
}
/** erg/s of the strongest line of each gas row, per 1e6 Lsun r: [O III] 5007, H-alpha, [N II] 6584. */
export function nebulaUnit(): [number, number, number] {
  const l = nebularLines({ q: 1, log10U: NEB_LOG_U, oh: gasParams.solarOH, ageYr: 10 ** NEBULA_LOG_AGE, neCm3: 10 }), ha = haPerMillionLsunR(NEBULA_LOG_AGE, 0);
  return [ha * l.OIII5007 / l.Ha, ha, ha * l.NII6584 / l.Ha];
}
/** Gas and star rows of a compiled band table at NEBULA_LOG_AGE and solar metals. */
export function youngLight(lut: Float32Array) {
  const at = (offset: number, c: number) => stellarGrid(NEBULA_LOG_AGE, 0, 0, SED_TABLE.grids.log10_z_solar.map((_, z) =>
    SED_TABLE.grids.log10_age_yr.map((_a, a) => lut[4 * (offset + z * BAND_LUT_N_AGE + a) + c]!)));
  return { stars: [0, 1, 2].map(c => at(BAND_LUT_HEADER_VEC4S, c)), gas: [0, 1, 2].map(c => at(BAND_LUT_HEADER_VEC4S + BAND_LUT_N_STAR, c)) };
}

function nebularTable(lineWeight: (restUm: number) => number, contWeights: Float64Array) {
  return LINE_SHARE.map((row, iz) => row.map((lines, ia) => {
    let cont = 0;
    const spec = NEB_CONT[iz]![ia]!;
    for (let l = 0; l < contWeights.length; l++) cont += spec[l]! * contWeights[l]!;
    let line = 0;
    lines.forEach(([um, share], i) => { if (!onlyGroup || inGroup[i] === onlyGroup) line += share * lineWeight(um); });
    return (!onlyGroup && raw.grids.log10_age_yr[ia]! <= NEB_MAX_LOG_AGE ? cont : 0) + (HA_E[iz]?.[ia] ?? 0) * line;
  }));
}

/** Rest-frame grid weights of a registered band at redshift z (sum 1). */
function bandGridWeights(bandId: string, redshiftZ: number) {
  const band = bands.get(bandId)!;
  const grid = SED_TABLE.scrubber.wavelength_um;
  const w = new Float64Array(grid.length);
  let j = 1;
  for (const [i, weight] of band.weights) {
    const rest = grid[i]! / (1 + redshiftZ);
    while (j < grid.length - 1 && grid[j]! < rest) j++;
    const t = Math.min(1, Math.max(0, (rest - grid[j-1]!) / (grid[j]! - grid[j-1]!)));
    w[j-1]! += weight * (1-t);
    w[j]! += weight * t;
  }
  return w;
}

/** A line's weight in grid-weighted channels (film layers, synthetic filters): w_bin / d ln(lambda). */
function gridLineWeight(w: Float64Array) {
  const grid = SED_TABLE.scrubber.wavelength_um;
  return (restUm: number) => {
    let i = 1;
    while (i < grid.length - 1 && grid[i]! < restUm) i++;
    const lo = Math.sqrt(grid[i - 1]! * grid[i]!);
    const k = restUm < lo ? i - 1 : i;
    const dln = Math.log(grid[Math.min(k + 1, grid.length - 1)]! / grid[Math.max(k - 1, 0)]!) / 2;
    return (w[k] ?? 0) / dln;
  };
}

function interpBandZ(
  bandId: string,
  redshiftZ: number,
  fspsOnly = false,
): { sc: number[][]; sn: number[][]; dd: number[][]; dp: number[][]; kExt: number } {
  const band = bands.get(bandId);
  if (!band) throw new Error('Unknown filter ' + bandId);
  // Preserve native FSPS/DL07 integrations only for the same SVO release.
  const b = fspsOnly ? raw.bands[bandId] : nativeProfiles.get(band.svoFilterId);
  if (!b || (!fspsOnly && b.detector_type !== band.response)) {
    const grid = SED_TABLE.scrubber.wavelength_um;
    const w = new Float64Array(grid.length);
    let kExt = 0;
    let j = 1;
    for (const [i, weight] of band.weights) {
      const rest = grid[i]! / (1 + redshiftZ);
      while (j < grid.length - 1 && grid[j]! < rest) j++;
      const t = Math.min(1, Math.max(0, (rest - grid[j-1]!) / (grid[j]! - grid[j-1]!)));
      w[j-1]! += weight * (1-t);
      w[j]! += weight * t;
      kExt += weight * attenuationKLambda(rest);
    }
    const out = integrateSed(w, bandGrainOptics(bandId, redshiftZ)?.k ?? kExt);
    if (!fspsOnly) out.sn = nebularTable((um) => lineFilterWeight(bandId, um, redshiftZ), w);
    return out;
  }
  const zg = SED_TABLE.grids.redshift_z;
  const zClamped = Math.min(Math.max(redshiftZ, zg[0] ?? 0), zg[zg.length - 1] ?? 0.2);
  let hi = 1;
  while (hi < zg.length - 1 && (zg[hi] ?? 0) < zClamped) hi++;
  const lo = hi - 1;
  const zLo = zg[lo] ?? 0;
  const zHi = zg[hi] ?? 0.025;
  const t = (zClamped - zLo) / Math.max(zHi - zLo, 1e-8);

  const lerp2d = (a0: number[][], a1: number[][]): number[][] =>
    a0.map((row, i) => row.map((v, j) => (1 - t) * v + t * (a1[i]?.[j] ?? v)));

  // Preserve the native-resolution spectrum within each bin. Apply
  // only the band-integrated difference between the two continua.
  const sc = lerp2d(b.star_cont_by_z[lo] ?? [], b.star_cont_by_z[hi] ?? []);
  const first = mastar.firstBin, last = first + mastar.flux[0]![0]!.length;
  if (!fspsOnly) for (const [i, weight] of band.weights) {
    const rest = wavelengths[i]! / (1 + zClamped);
    if (rest <= wavelengths[first - 1]! || rest >= wavelengths[last]!) continue;
    let j = first;
    while (wavelengths[j]! < rest) j++;
    const u = (rest - wavelengths[j-1]!) / (wavelengths[j]! - wavelengths[j-1]!);
    for (let z = 0; z < sc.length; z++) {
      for (let a = mastar.firstAge; a < sc[z]!.length; a++) {
        const base = raw.scrubber.star_cont[z]![a]!, next = star_cont[z]![a]!;
        sc[z]![a]! += weight * ((1-u) * (next[j-1]! - base[j-1]!) + u * (next[j]! - base[j]!));
      }
    }
  }
  return {
    sc,
    sn: fspsOnly ? lerp2d(b.star_neb_delta_by_z[lo] ?? [], b.star_neb_delta_by_z[hi] ?? []) :
      nebularTable((um) => lineFilterWeight(bandId, um, zClamped), bandGridWeights(bandId, zClamped)),
    dd: lerp2d(b.dust_diff_by_z[lo] ?? [], b.dust_diff_by_z[hi] ?? []),
    dp: lerp2d(b.dust_pdr_by_z[lo] ?? [], b.dust_pdr_by_z[hi] ?? []),
    // The grain model through the native throughput (the baked k_ext_by_z
    // used a toy power-law curve). The frozen Python twin keeps its bake.
    kExt: (fspsOnly ? undefined : bandGrainOptics(bandId, zClamped)?.k) ??
      (1 - t) * (b.k_ext_by_z[lo] ?? 1) + t * (b.k_ext_by_z[hi] ?? 1),
  };
}

/** Rest-frame AB flux ratios to solar-normalized SDSS r, for LF moments. */
export function stellarColourGrid() {
  return { g: interpBandZ('sdss.g', 0).sc, i: interpBandZ('sdss.i', 0).sc };
}

function scrubberBandTables(
  lamObsUm: number,
  redshiftZ: number,
  relBandwidth = 0.14,
): { sc: number[][]; sn: number[][]; dd: number[][]; dp: number[][]; kExt: number } {
  const lamRest = SED_TABLE.scrubber.wavelength_um;
  const sigma = Math.max(relBandwidth * lamObsUm, 0.008);
  const w = new Float64Array(lamRest.length);
  let wSum = 0;
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let l = 0; l < lamRest.length; l++) {
    const lamObs = (lamRest[l] ?? 0.5) * (1 + redshiftZ);
    const dist = Math.abs(lamObs - lamObsUm);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = l;
    }
    const val = Math.exp(-0.5 * ((lamObs - lamObsUm) / sigma) ** 2) / Math.max(lamObs, 1e-6);
    w[l] = val;
    wSum += val;
  }
  if (wSum <= 1e-30) {
    w.fill(0);
    w[bestIdx] = 1.0;
  } else {
    for (let l = 0; l < w.length; l++) w[l] = (w[l] ?? 0) / wSum;
  }

  return integrateSed(w, attenuationKLambda(lamObsUm / (1 + redshiftZ)));
}

function integrateSed(w: Float64Array, kExt: number) {
  const dot3 = (cube: number[][][]): number[][] =>
    cube.map((mat) =>
      mat.map((spec) => {
        let acc = 0;
        for (let l = 0; l < w.length; l++) acc += (spec[l] ?? 0) * (w[l] ?? 0);
        return acc;
      }),
    );

  return {
    sc: dot3(SED_TABLE.scrubber.star_cont),
    sn: nebularTable(gridLineWeight(w), w),
    dd: dot3(SED_TABLE.scrubber.dust_diff),
    dp: dot3(SED_TABLE.scrubber.dust_pdr),
    kExt,
  };
}

export interface CompiledBandLut {
  /** 331 * 4 = 1,324 float32s (5,296 bytes), byte-matched to Python compile_band_lut. */
  lut: Float32Array<ArrayBuffer>;
  kExt: [number, number, number];
  displayWeightsRgb: [number, number, number];
  displayGain: number;
  luptonQ: number;
}

// Only the explicit HST display supplement assigns F658N to an RGB
// channel. Keep the line in red. Science taps integrate each filter.
// Rest-frame line supplement only. The scrubber's 236 Å cell
// dilutes Hα relative to ACS F658N. Subtract a local linear baseline
// and convert the integrated blend to a photon-weighted flux density.
// T(6563) / integral(T d ln lambda) from HST__ACS_WFC.F658N.csv.
// Detector taps and custom filter observations retain the normal LUT.
function displayLine(band: string, z: number) {
  if (band !== 'hst.acs.f658n') return interpBandZ(band, z).sn;
  return integratedBlend(.433927 / .0050488);
}

function integratedBlend(scale: number) {
  const grid = SED_TABLE.scrubber.wavelength_um;
  const i = grid.findIndex(x => x >= .65);
  const width = .5 * Math.log(grid[i + 1]! / grid[i - 1]!);
  const factor = width * scale;
  return SED_TABLE.scrubber.star_neb_delta.map(row => row.map(v =>
    factor * Math.max(0, v[i]! - .5 * (v[i - 1]! + v[i + 1]!))));
}

const NARROWBAND_DISPLAY = [1, 0, 0] as const;

/**
 * The observation inputs the band tables depend on. Display parameters
 * (gain, stretch, exposure, tone) act after the detector and are not here, so
 * they never rebuild the tables or re-deposit the dust volume.
 * `halphaNarrowbandWeight` still adds the line to the red transport channel;
 * it leaves this key when F658N becomes its own filter.
 */
export function transportKey(obs: ObsState): string {
  return [obs.filmDevice ?? '', obs.presentMode, obs.surveyPreset, obs.bandIds.join(','),
    obs.bandWavelengthsUm.join(','), obs.distanceMpc, obs.redshiftZ, bandRedshift(obs), obs.halphaNarrowbandWeight ?? ''].join(':');
}

// Weights that render a 5900 K black body neutral in F625W, F555W and F475W,
// with their luminance gain. That is the white of the Hubble BVI weights in their own
// filters. The ideal camera borrows that survey but not its filters: with the
// BVI weights its white fell to 4340 K and every galaxy turned blue-grey.
export const VISIBLE_WEIGHTS: [number, number, number] = [.828, 1.009, 1.291];

/** Display-only stretch terms, evaluated every frame from the observation. */
export function displayStretch(obs: ObsState) {
  const preset = obs.surveyPreset !== 'custom_lambda' && obs.surveyPreset !== 'custom_bands'
    ? SURVEY_PRESETS[obs.surveyPreset] : null;
  return {
    displayWeightsRgb: preset ? preset.bandIds.every((id, i) => id === obs.bandIds[i]) ? preset.displayWeightsRgb : VISIBLE_WEIGHTS : [0.88, 1.0, 1.18] as [number, number, number],
    displayGain: (preset ? preset.displayGain : 0.44) * (obs.displayGainMult ?? 1.0),
    luptonQ: obs.luptonQ ?? (preset ? preset.luptonQ : 8.5),
  };
}

/** Build the 331 x vec4<f32> GPU BandLutBuffer matching Python SpectralLibrary.compile_band_lut. */
export function compileBandLut(obs: ObsState, fspsOnly = false): CompiledBandLut {
  const fluxScale = observedFluxScale(obs.distanceMpc, obs.redshiftZ);
  const lut = new Float32Array(new ArrayBuffer(BAND_LUT_TOTAL_VEC4S * 4 * 4));

  // Header: 44 floats (11 x vec4<f32>)
  for (let i = 0; i < BAND_LUT_N_Z; i++) lut[i] = SED_TABLE.grids.log10_z_solar[i] ?? 0;
  for (let i = 0; i < BAND_LUT_N_AGE; i++) lut[LUT_AGE + i] = SED_TABLE.grids.log10_age_yr[i] ?? 0;
  for (let i = 0; i < BAND_LUT_N_QPAH; i++) lut[LUT_QPAH + i] = SED_TABLE.grids.q_pah[i] ?? 0;
  for (let i = 0; i < BAND_LUT_N_UMIN; i++) lut[LUT_UMIN + i] = SED_TABLE.grids.log10_u_min[i] ?? 0;
  lut[LUT_FLUX] = fluxScale;
  lut[LUT_FLUX + 1] = obs.redshiftZ;

  const kExt: [number, number, number] = [1, 1, 1];
  const offSc = BAND_LUT_HEADER_VEC4S * 4;
  const offSn = (BAND_LUT_HEADER_VEC4S + BAND_LUT_N_STAR) * 4;
  const offDd = (BAND_LUT_HEADER_VEC4S + 2 * BAND_LUT_N_STAR) * 4;
  const offDp = (BAND_LUT_HEADER_VEC4S + 2 * BAND_LUT_N_STAR + BAND_LUT_N_DUST) * 4;

  // Store bolometric ratios in w components of stellar tables
  for (let iz = 0; iz < BAND_LUT_N_Z; iz++) {
    for (let ia = 0; ia < BAND_LUT_N_AGE; ia++) {
      const idx = (iz * BAND_LUT_N_AGE + ia) * 4;
      lut[offSc + idx + 3] = SED_TABLE.grids.bol_uv_nir_per_lr_cont[iz]?.[ia] ?? 1;
      lut[offSn + idx + 3] = SED_TABLE.grids.bol_uv_nir_per_lr_neb[iz]?.[ia] ?? 1;
    }
  }

  const isDisplay = obs.presentMode === 1;
  const preset =
    obs.surveyPreset !== 'custom_lambda' && obs.surveyPreset !== 'custom_bands'
      ? SURVEY_PRESETS[obs.surveyPreset]
      : null;

  const stock = isDisplay && obs.filmDevice && obs.filmDevice !== 'telescope'
    ? filmDevice(obs.filmDevice).stock : undefined;
  const halphaWeight = isDisplay && !stock
    ? (obs.halphaNarrowbandWeight ?? preset?.halphaNarrowbandWeight ?? 0)
    : 0;
  const haSn =
    halphaWeight > 0 && preset?.halphaBandId
      ? displayLine(preset.halphaBandId, bandRedshift(obs))
      : null;

  for (let c = 0; c < 3; c++) {
    const mixTerms = isDisplay && !stock && preset?.channelMix ? preset.channelMix[c] : null;

    if (mixTerms && mixTerms.length > 0) {
      let kWeighted = 0;
      let wNorm = 0;
      const tabs = mixTerms.map((term) => {
        const t =
          bands.has(term.bandId)
            ? interpBandZ(term.bandId, bandRedshift(obs))
            : scrubberBandTables(obs.bandWavelengthsUm[c] ?? 0.55, bandRedshift(obs));
        if (!term.nebularDeltaOnly) {
          kWeighted += term.weight * t.kExt;
          wNorm += term.weight;
        }
        return { term, t };
      });
      kExt[c] = wNorm > 1e-8 ? kWeighted / wNorm : 1.0;

      const haMult = NARROWBAND_DISPLAY[c]! * halphaWeight;
      for (let iz = 0; iz < BAND_LUT_N_Z; iz++) {
        for (let ia = 0; ia < BAND_LUT_N_AGE; ia++) {
          let scSum = 0;
          let snSum = haSn ? haMult * (haSn[iz]?.[ia] ?? 0) : 0;
          for (const { term, t } of tabs) {
            if (!term.nebularDeltaOnly) scSum += term.weight * (t.sc[iz]?.[ia] ?? 0);
            snSum += term.weight * (t.sn[iz]?.[ia] ?? 0);
          }
          const idx = (iz * BAND_LUT_N_AGE + ia) * 4;
          lut[offSc + idx + c] = scSum * fluxScale;
          lut[offSn + idx + c] = snSum * fluxScale;
        }
      }
      for (let iq = 0; iq < BAND_LUT_N_QPAH; iq++) {
        for (let iu = 0; iu < BAND_LUT_N_UMIN; iu++) {
          let ddSum = 0;
          let dpSum = 0;
          for (const { term, t } of tabs) {
            if (!term.nebularDeltaOnly) {
              ddSum += term.weight * (t.dd[iq]?.[iu] ?? 0);
              dpSum += term.weight * (t.dp[iq]?.[iu] ?? 0);
            }
          }
          const idx = (iq * BAND_LUT_N_UMIN + iu) * 4;
          lut[offDd + idx + c] = ddSum * fluxScale;
          lut[offDp + idx + c] = dpSum * fluxScale;
        }
      }
    } else {
      const bid = obs.bandIds[c] ?? '';
      const lam = obs.bandWavelengthsUm[c] ?? 0.55;
      const layer = stock && layerBasis(stock,c,SED_TABLE.scrubber.wavelength_um,bandRedshift(obs));
      const tab = layer ? integrateSed(layer.weights,attenuationKLambda(layer.restUm)) :
        obs.surveyPreset !== 'custom_lambda' && bands.has(bid)
          ? interpBandZ(bid, bandRedshift(obs), fspsOnly)
          : scrubberBandTables(lam, bandRedshift(obs));
      kExt[c] = tab.kExt;

      // Rest-frame narrowband supplement in the red display channel.
      const haMult = NARROWBAND_DISPLAY[c]! * halphaWeight;

      for (let iz = 0; iz < BAND_LUT_N_Z; iz++) {
        for (let ia = 0; ia < BAND_LUT_N_AGE; ia++) {
          const idx = (iz * BAND_LUT_N_AGE + ia) * 4;
          const extraHa = haSn ? haMult * (haSn[iz]?.[ia] ?? 0) : 0;
          lut[offSc + idx + c] = (tab.sc[iz]?.[ia] ?? 0) * fluxScale;
          lut[offSn + idx + c] = ((tab.sn[iz]?.[ia] ?? 0) + extraHa) * fluxScale;
        }
      }
      for (let iq = 0; iq < BAND_LUT_N_QPAH; iq++) {
        for (let iu = 0; iu < BAND_LUT_N_UMIN; iu++) {
          const idx = (iq * BAND_LUT_N_UMIN + iu) * 4;
          lut[offDd + idx + c] = (tab.dd[iq]?.[iu] ?? 0) * fluxScale;
          lut[offDp + idx + c] = (tab.dp[iq]?.[iu] ?? 0) * fluxScale;
        }
      }
    }
  }

  return { lut, kExt, ...displayStretch(obs) };
}

/** Balmer lines in the Case-B line taps: one line per channel, [R, G, B]. */
export const LINE_TAP_LINES = ['Ha', 'Hb', 'Hg'] as const;

/**
 * Case-B hydrogen line taps (`lineHa`, `lineHaObserved`): channel c holds
 * line LINE_TAP_LINES[c] alone, as the flux of a top-hat one unit of
 * ln(lambda) wide (E = F / nu; F = E * nu). Stellar continuum and dust
 * emission are zero. Each record's line light is normalised so that its
 * Hα equals Case B from its ionising rate (`nebularFraction`), so channel R
 * is Hα = Q alpha_eff h nu per record, and the other Balmer lines follow
 * from the Storey & Hummer ratios at 10^4 K and 100 cm^-3. The extinction
 * of each channel is k at that line's observed wavelength.
 * The bolometric ratios in w are kept, so culling bounds are unchanged.
 */
export function compileLineTapLut(obs: ObsState): CompiledBandLut {
  const compiled = compileBandLut(obs);
  const lut = compiled.lut;
  const fluxScale = observedFluxScale(obs.distanceMpc, obs.redshiftZ);
  const ha = integratedBlend(1);
  const offSc = BAND_LUT_HEADER_VEC4S * 4;
  const offSn = (BAND_LUT_HEADER_VEC4S + BAND_LUT_N_STAR) * 4;
  const offDd = (BAND_LUT_HEADER_VEC4S + 2 * BAND_LUT_N_STAR) * 4;
  const haUm = lineRestUm('Ha');
  // E scales as F * lambda: the line's flux ratio times its wavelength ratio.
  const ratio = LINE_TAP_LINES.map((line) =>
    caseBPerPhoton(line) / caseBPerPhoton('Ha') * lineRestUm(line) / haUm);
  for (let iz = 0; iz < BAND_LUT_N_Z; iz++) {
    for (let ia = 0; ia < BAND_LUT_N_AGE; ia++) {
      const idx = (iz * BAND_LUT_N_AGE + ia) * 4;
      for (let c = 0; c < 3; c++) {
        lut[offSc + idx + c] = 0;
        lut[offSn + idx + c] = (ha[iz]?.[ia] ?? 0) * ratio[c]! * fluxScale;
      }
    }
  }
  for (let i = 0; i < 2 * BAND_LUT_N_DUST; i++) {
    for (let c = 0; c < 3; c++) lut[offDd + 4 * i + c] = 0;
  }
  compiled.kExt = LINE_TAP_LINES.map((line) => attenuationKLambda(lineRestUm(line))) as [number, number, number];
  return compiled;
}

/** Observed wavelengths of the line-tap channels, for albedo, g and the march. */
export function lineTapWavelengthsUm(redshiftZ: number): [number, number, number] {
  return LINE_TAP_LINES.map((line) => lineRestUm(line) * (1 + redshiftZ)) as [number, number, number];
}

// Integrate the continuum-subtracted H-alpha blend in the same coarse
// rest-frame spectral cell as displayLine. Convert the AB r-band unit
// (10^6 suns at 10 pc, M_r = 4.65) to spectral luminosity in erg/s/Hz.
const haBlend = integratedBlend((2.99792458e14 / .6563) * solarLnu * 1e6);

export function haPerMillionLsunR(age: number, logZ: number) {
  return stellarGrid(age, logZ, 0, haBlend);
}

/** Bolometric UV-NIR (0.09-3.0 um) L_{sun,bol} / L_{sun,r} lookup for CPU dust energy balance. */
export function bolometricUvNirPerLr(log10AgeYr: number, log10ZSolar: number, fNeb: number): number {
  return stellarGrid(log10AgeYr, log10ZSolar, fNeb);
}

// Use the same synthetic 550 nm response and interpolation as the renderer
// to turn the catalogue's V measurement into a normalisation for all bands.
const visualGrid = scrubberBandTables(.55, 0).sc;
export function visualContinuum(age: number, logZ: number) {
  return stellarGrid(age, logZ, 0, visualGrid);
}

function stellarGrid(log10AgeYr: number, log10ZSolar: number, fNeb: number, grid?: number[][]): number {
  const ages = SED_TABLE.grids.log10_age_yr;
  const zs = SED_TABLE.grids.log10_z_solar;
  const a = Math.min(Math.max(log10AgeYr, ages[0] ?? 6), ages[ages.length - 1] ?? 10.15);
  const z = Math.min(Math.max(log10ZSolar, zs[0] ?? -1.5), zs[zs.length - 1] ?? 0.25);

  let ia1 = 1;
  while (ia1 < ages.length - 1 && (ages[ia1] ?? 0) < a) ia1++;
  const ia0 = ia1 - 1;
  const fa = (a - (ages[ia0] ?? 0)) / Math.max((ages[ia1] ?? 1) - (ages[ia0] ?? 0), 1e-8);

  let iz1 = 1;
  while (iz1 < zs.length - 1 && (zs[iz1] ?? 0) < z) iz1++;
  const iz0 = iz1 - 1;
  const fz = (z - (zs[iz0] ?? 0)) / Math.max((zs[iz1] ?? 1) - (zs[iz0] ?? 0), 1e-8);

  const w00 = (1 - fz) * (1 - fa);
  const w01 = (1 - fz) * fa;
  const w10 = fz * (1 - fa);
  const w11 = fz * fa;

  if (grid) return w00 * grid[iz0]![ia0]! + w01 * grid[iz0]![ia1]! +
    w10 * grid[iz1]![ia0]! + w11 * grid[iz1]![ia1]!;
  const bc =
    w00 * (SED_TABLE.grids.bol_uv_nir_per_lr_cont[iz0]?.[ia0] ?? 1) +
    w01 * (SED_TABLE.grids.bol_uv_nir_per_lr_cont[iz0]?.[ia1] ?? 1) +
    w10 * (SED_TABLE.grids.bol_uv_nir_per_lr_cont[iz1]?.[ia0] ?? 1) +
    w11 * (SED_TABLE.grids.bol_uv_nir_per_lr_cont[iz1]?.[ia1] ?? 1);
  const bn =
    w00 * (SED_TABLE.grids.bol_uv_nir_per_lr_neb[iz0]?.[ia0] ?? 1) +
    w01 * (SED_TABLE.grids.bol_uv_nir_per_lr_neb[iz0]?.[ia1] ?? 1) +
    w10 * (SED_TABLE.grids.bol_uv_nir_per_lr_neb[iz1]?.[ia0] ?? 1) +
    w11 * (SED_TABLE.grids.bol_uv_nir_per_lr_neb[iz1]?.[ia1] ?? 1);

  const fn = Math.min(Math.max(fNeb, 0), 1);
  return (1 - fn) * bc + fn * bn;
}

// Each additional raster holds at most one filter per channel. Keep the
// display LUT intact for extinction, culling and exposure metering.
// The F658N line stays in the primary red channel (no separate layer): a
// layer re-deposits and re-marches the dust volume every frame.
export function displaySupplements(obs: ObsState) {
  const layers: { lut: Float32Array<ArrayBuffer>; wavelengths: number[]; narrow: boolean }[] = [];
  if (obs.presentMode !== 1) return layers;
  const preset =
    obs.surveyPreset === 'custom_bands' || obs.surveyPreset === 'custom_lambda'
      ? undefined
      : SURVEY_PRESETS[obs.surveyPreset];
  const mix = preset?.channelMix;
  const scale = observedFluxScale(obs.distanceMpc, obs.redshiftZ);
  function layer(terms: (SurveyBandMixTerm | undefined)[], narrow: boolean) {
    const lut = new Float32Array(BAND_LUT_TOTAL_VEC4S * 4);
    const wavelengths = terms.map((term, c) => {
      if (!term) return 0;
      const band = bands.get(term.bandId);
      const wavelength = band?.effectiveWavelengthUm ?? obs.bandWavelengthsUm[c]!;
      const tab = band
        ? interpBandZ(term.bandId, bandRedshift(obs))
        : scrubberBandTables(wavelength, bandRedshift(obs));
      if (narrow && term.nebularDeltaOnly) tab.sn = displayLine(term.bandId, bandRedshift(obs));
      let offset = BAND_LUT_HEADER_VEC4S * 4 + c;
      for (const table of [tab.sc, tab.sn, tab.dd, tab.dp]) {
        for (const row of table)
          for (const value of row) {
            if (!term.nebularDeltaOnly || table === tab.sn)
              lut[offset] = value * term.weight * scale;
            offset += 4;
          }
      }
      return wavelength;
    });
    layers.push({ lut, wavelengths, narrow });
  }
  if (mix)
    for (let i = 1; i < Math.max(...mix.map((channel) => channel.length)); i++)
      layer(
        mix.map((channel) => channel[i]),
        false,
      );
  return layers;
}

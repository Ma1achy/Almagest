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
} from '../../engine/config';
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
} from '../../engine/config';
import { filmDevice, layerBasis } from '../../engine/film/device';
import { radiance } from '../../core/planck';
import mastar from '../../generated/mastar.json';
import sedTableRaw from '../../generated/default_sed_v2.json';
import { BAND_LAYERS, channelMixFor, whiteOf } from '../../engine/camera/observe/band-colours';
import type { DiffractionSpikeMode, ObsState, ProceduralGalaxyParams, SurveyPresetId } from './types';
import { caseBPerPhoton, lineRestUm } from './physics/gas/lines';
import { bandGrainOptics, grainK, grainOptics, type BandOptics } from './physics/dust/grain';
import { FLOW_SPECTRA, flowSpectrumIndex, radioWeights } from './physics/gas/flow-spectra';
import { NEBULAR_LINES, continuumOverHa, nebularLines, nebularRestUm, nebularTemperature, gridLogU, stromgrenLogU } from './physics/gas/nebula';
import { lineFilterWeight } from './physics/gas/lines';
import { CONE_PARTS, coneBands, coneOf, coneSamples } from './physics/cones';
import { params as gasParams } from './physics/data/params';
import { channelTransport, type Passband } from './physics/spectrum/band';
import { H, M_H, MSUN, PC, TAU_V_PER_H, umOfNu } from '../../core/spectrum-domain';
import { H21 } from './physics/spectrum/lines';
import { channelBand, channelNote, inTable, longWave, type ChannelNote } from './physics/spectrum/passband';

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

/**
 * Red glow of dust in ultraviolet and blue light (extended red emission). Band: 0.644 um, 0.0968 um wide,
 * from light absorbed below 0.55 um (Gordon, Witt & Friedmann 1998, astro-ph/9712032). Yield, photons out over
 * photons absorbed: 0.10 +- 0.03 there (Pioneer, high latitude); 0.07 and 0.02 from the glow over all dust infrared,
 * .018 and .005 in the south and the north (Chellew+2022, 2201.01378, spectra of blank sky), on this model's .026
 * at .10. The middle one stands; it varies from place to place by a factor of a few.
 */
export const RED_GLOW = { um: .6441, width: .0968, yield: .07, below: .55 } as const;
/** Its spectrum in the units of star_cont, for 1e6 L_sun of glow. */
const RED_GLOW_SED = (() => {
  const v = wavelengths.map((um) => Math.exp(-Math.PI * ((um - RED_GLOW.um) / RED_GLOW.width) ** 2) * um * um);
  const sum = v.reduce((t, x, i) => t + x * 2.99792458e14 * dLog / wavelengths[i]!, 0);
  return v.map((x) => x * 3.828e33 / (solarLnu * sum));
})();

type BuiltinSurveyId = Exclude<SurveyPresetId, 'custom_lambda' | 'custom_bands'>;

export interface SurveyBandMixTerm {
  bandId: string;
  weight: number;
  /** If true, only adds the continuum-subtracted nebular line excess (`sn`) of this band. */
  nebularDeltaOnly?: boolean;
}

export interface SurveyPresetConfig {
  id: BuiltinSurveyId;
  camera: import('../../engine/config').PhysicalCameraPresetId;
  bandCameras?: Record<string, import('../../engine/config').PhysicalCameraPresetId>;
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
 * Extinction k(lambda) = A_lambda / A_V of the grain model (makers/galaxy/physics/dust/grain.ts,
 * WD01/D03 silicate-graphite-PAH) at rest wavelength lamUm.
 */
export function attenuationKLambda(lamUm: number, rV = 3.1): number {
  return grainK(lamUm, rV);
}

let filmOptics: { key: string; value: [BandOptics, BandOptics, BandOptics] } | undefined;
/** Per emulsion layer, at the wavelength compileBandLut takes its extinction from (called every frame). */
function filmGrainOptics(id: Parameters<typeof filmDevice>[0], redshiftZ: number) {
  const key = `${id}|${redshiftZ}`;
  if (filmOptics?.key !== key) {
    const { stock } = filmDevice(id);
    filmOptics = { key, value: [0, 1, 2].map(c =>
      grainOptics(layerBasis(stock, c, SED_TABLE.scrubber.wavelength_um, redshiftZ).restUm)) as [BandOptics, BandOptics, BandOptics] };
  }
  return filmOptics.value;
}

/**
 * Grain optics per transport channel: over the filter's throughput when the
 * channel is one registered filter, else at the given rest wavelengths.
 */
export function channelGrainOptics(obs: ObsState, restUm: readonly [number, number, number]): [BandOptics, BandOptics, BandOptics] {
  // Film records with its emulsion layers, whatever survey it replaced.
  if (obs.presentMode === 1 && obs.filmDevice && obs.filmDevice !== 'telescope') return filmGrainOptics(obs.filmDevice, obs.redshiftZ);
  const mixed = obs.presentMode === 1 && !!channelMixFor(obs);
  return restUm.map((lam, c) => {
    const id = obs.bandIds[c] ?? '';
    const band = !mixed && obs.surveyPreset !== 'custom_lambda' && bands.has(id) ? bandGrainOptics(id, bandRedshift(obs)) : null;
    const custom = band ? null : customBand(obs, c);
    return band ?? (custom && !tableBand(obs, custom, c) ? channelExtinction(custom) : grainOptics(lam));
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

/** Redshift of each galaxy of the scene, in its order (makers/galaxy/scene/galaxy-spec.ts). */
export const galaxyRedshifts = (params: Pick<ProceduralGalaxyParams, 'placements'>, obs: ObsState): number[] =>
  params.placements?.length ? params.placements.map((p) => p.redshiftZ ?? obs.redshiftZ) : [obs.redshiftZ];

/**
 * The observation as it is of a galaxy at redshift z. The scene's geometry already carries its angular-diameter
 * distance, so only the redshift's own dimming is left: at one angular distance the luminosity distance goes as
 * (1 + z)^2, which with the band's (1 + z) dims a surface by (1 + z)^-3 per unit frequency.
 */
export const observationAt = (obs: ObsState, z: number): ObsState => z === obs.redshiftZ ? obs :
  { ...obs, redshiftZ: z, distanceMpc: obs.distanceMpc * ((1 + z) / (1 + obs.redshiftZ)) ** 2 };

/** Single-scattering albedo and asymmetry of the grain model per channel, over the filter's throughput where it has one, else at its rest wavelength. */
export function bandScattering(obs: ObsState): { restUm: [number, number, number]; albedo: number[]; g: number[] } {
  const inv = 1 / Math.max(1 + obs.redshiftZ, 1), lam = resolveBandWavelengthsUm(obs);
  const restUm = [0, 1, 2].map((c) => Math.max(lam[c]! * inv, 0.09)) as [number, number, number];
  const o = channelGrainOptics(obs, restUm);
  return { restUm, albedo: o.map((x) => x.albedo), g: o.map((x) => x.g) };
}

export function observedFluxScale(distanceMpc: number, redshiftZ: number): number {
  const d2 = Math.max(distanceMpc * distanceMpc, 1e-12);
  return ((1.0 + redshiftZ) * SED_TABLE.units.lum_1e6_lsun_r_to_nmgy_mpc2) / d2;
}

// Nebular emission of the ionised gas, per unit of a record's line light.
// Hα is the Case-B line the record's ionising rate gives (nebularFraction
// normalises line light to it); the other lines follow from the region's
// physical state (makers/galaxy/physics/gas/nebula.ts: Byler+17 metal lines at the gas-phase
// abundances, Case-B hydrogen at T_e). Each line enters a filter at its
// observed wavelength. The nebular continuum stays the SSP table's smooth part.
// Records carry no ionisation parameter yet: the table uses the Strömgren U
// of a typical rendered region (Q = 1e50 s^-1, n = 10 cm^-3).
const NEB_LOG_U = gridLogU(stromgrenLogU(1e50, 10));
// FSPS adds nebular emission up to 2e7 yr.
const NEB_MAX_LOG_AGE = Math.log10(2e7);
const HA_E = (() => {
  const grid = raw.scrubber.wavelength_um;
  const i = grid.findIndex(x => x >= .65);
  const width = .5 * Math.log(grid[i + 1]! / grid[i - 1]!);
  return raw.scrubber.star_neb_delta.map(row => row.map(v => width * Math.max(0, v[i]! - .5 * (v[i - 1]! + v[i + 1]!))));
})();
const RAW_GRID = raw.scrubber.wavelength_um;
// The modelled lines end at Brγ. Redward of it the SSP table keeps its own
// nebular spectrum (its infrared lines, from [Ar II] 7.0 to [O III] 88 um, outshine
// the continuum by up to 1e3), except for Brα, a line of its own below.
// Past the last line ([N II] 205 um) free-free is left: the table's is one
// spectrum for every metallicity, that of 10,000 K gas (18 % above ours at 1 mm).
const TABLE_FROM_UM = 2.25, TABLE_TO_UM = 220, BRA_UM = [3.75, 4.35] as const;
const fromTable = (um: number) => um > TABLE_FROM_UM && um < TABLE_TO_UM && !(um > BRA_UM[0] && um < BRA_UM[1]);
// Nebular continuum of the same regions (Byler+17 CLOUDY), tied to the
// record's Hα: L_nu = (L_nu / L_Hα) * L_Hα, in table units per Hα line flux.
const NEB_CONT = raw.grids.log10_z_solar.map((logZ, iz) => raw.grids.log10_age_yr.map((age, ia) => {
  const ha = (HA_E[iz]?.[ia] ?? 0) * 2.99792458e14 / lineRestUm('Ha');
  const table = raw.scrubber.star_neb_delta[iz]![ia]!;
  return continuumOverHa(gasParams.solarOH + logZ, 10 ** age).map((v, i) => fromTable(RAW_GRID[i]!) ? table[i]! : v * ha);
}));
// He I 1.083 um over Hα (E = F lambda): the table's blend with Paγ, less the Case B Paγ.
const HE_I_UM = 1.0833;
const HE_I_SHARE = (() => {
  const lo = RAW_GRID.findIndex(x => x > 1.0), hi = RAW_GRID.findIndex(x => x > 1.17);
  const paG = caseBPerPhoton('Pag') / caseBPerPhoton('Ha') * lineRestUm('Pag') / lineRestUm('Ha');
  return raw.scrubber.star_neb_delta.map((row, iz) => row.map((v, ia) => {
    const ha = HA_E[iz]![ia]!;
    if (!(ha > 0)) return 0;
    let e = 0;
    for (let i = lo + 1; i < hi; i++) {
      const base = v[lo]! + (v[hi]! - v[lo]!) * (i - lo) / (hi - lo);
      e += .5 * Math.log(RAW_GRID[i + 1]! / RAW_GRID[i - 1]!) * (v[i]! - base);
    }
    return Math.max(0, e / ha - paG);
  }));
})();
const LINE_SHARE = raw.grids.log10_z_solar.map((logZ, iz) => raw.grids.log10_age_yr.map((age, ia) => {
  const oh = gasParams.solarOH + logZ;
  const l = nebularLines({ q: 1, log10U: NEB_LOG_U, oh, ageYr: 10 ** age, neCm3: 10 });
  // E_l / E_Hα = (L_l lambda_l) / (L_Hα lambda_Hα).
  const lines = NEBULAR_LINES.map(name => [nebularRestUm(name), l[name] * nebularRestUm(name) / (l.Ha * nebularRestUm('Ha'))] as const);
  // Hydrogen lines outside that grid, at the same temperature.
  const te = nebularTemperature(oh);
  const more = (['Pag', 'Bra'] as const).map(name =>
    [lineRestUm(name), caseBPerPhoton(name, te, 10) * lineRestUm(name) / (caseBPerPhoton('Ha', te, 10) * lineRestUm('Ha'))] as const);
  return [...lines, ...more, [HE_I_UM, HE_I_SHARE[iz]![ia]!] as const];
}));

// Lines by the zone of an ionised region they come from; everything else is hydrogen-like.
const HIGH_ION = /^(OIII|NeIII|HeI)/, LOW_ION = /^(OII|NII)\d/, RIM_ION = /^(OI|SII)\d/;
type NebularGroup = 'high' | 'low' | 'rim' | 'none' | null;
/** Set only inside nebularGroupLight: the lines nebularTable counts (null: all, with the continuum). */
let nebularGroup: NebularGroup = null;
/** Set only inside studyLight: lines (um, energy over H-alpha's) that nebularTable counts in the place of a region's. */
let studyLines: readonly (readonly [number, number])[] | null = null;
// LINE_SHARE's order: the grid's lines, two more of hydrogen, helium at 1.083 um.
const inGroup = [...NEBULAR_LINES.map(n => HIGH_ION.test(n) ? 'high' : LOW_ION.test(n) ? 'low' : RIM_ION.test(n) ? 'rim' : 'mid'), 'mid', 'mid', 'high'];

/**
 * Band light per 1e6 Lsun r of young gas at log age 6.3 and solar metals: the high-ion lines, hydrogen with the
 * nebular continuum, [N II] and [O II], then the stars; [S II] and [O I], which come from the last of the light, are the
 * fourth numbers of the first three rows. The gas rows add up to the table the packets use.
 */
export function nebularGroupLight(obs: ObsState): Float32Array {
  const rowOf = (group: NebularGroup) => {
    nebularGroup = group;
    try { return youngLight(compileBandLut(obs).lut); } finally { nebularGroup = null; }
  };
  const all = rowOf(null), none = rowOf('none'), high = rowOf('high'), low = rowOf('low'), rim = rowOf('rim');
  const out = new Float32Array(16);
  for (let c = 0; c < 3; c++) {
    const h = high.gas[c]! - none.gas[c]!, l = low.gas[c]! - none.gas[c]!, r = rim.gas[c]! - none.gas[c]!;
    out[c] = h; out[4 + c] = all.gas[c]! - h - l - r; out[4 * c + 3] = r; out[8 + c] = l; out[12 + c] = all.stars[c]!;
  }
  return out;
}
export const NEBULA_LOG_AGE = 6.3;
/** Energy in each group's lines over H-alpha, in the state the rows stand for; [O II] 3727 is left out, a camera does not see it. */
export function nebulaGroupRatio(): Record<'high' | 'nitrogen' | 'sulphur', number> {
  const iz = raw.grids.log10_z_solar.reduce((b, z, i, a) => Math.abs(z) < Math.abs(a[b]!) ? i : b, 0);
  const ia = raw.grids.log10_age_yr.reduce((b, t, i, a) => Math.abs(t - NEBULA_LOG_AGE) < Math.abs(a[b]! - NEBULA_LOG_AGE) ? i : b, 0);
  const sum = (g: NebularGroup) => LINE_SHARE[iz]![ia]!.reduce((s, [um, share], i) => s + (inGroup[i] === g && (g !== 'low' || um > 0.5) ? share : 0), 0);
  return { high: sum('high'), nitrogen: sum('low'), sulphur: sum('rim') };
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

/**
 * Band light of a studied nebula's channels (engine/study/types.ts), each with the energy of the H-alpha that nebularGroupLight's unit stands for (haPerMillionLsunR, which
 * the caller divides by: 1e36 times less would not survive single precision): for every band table of a picture
 * (`tables`: compiles them) r, g, b of each channel. `at`: um and share of the energy.
 */
export function studyLight(channels: readonly { at: readonly (readonly [number, number])[] }[], tables: () => Float32Array[]): Float32Array[] {
  const unit = lineRestUm('Ha'), out: Float32Array[] = [];
  channels.forEach((c, i) => {
    studyLines = c.at.map(([um, share]) => [um, share * um / unit] as const);
    try { tables().forEach((t, b) => { (out[b] ??= new Float32Array(3 * channels.length)).set(youngLight(t).gas, 3 * i); }); } finally { studyLines = null; }
  });
  return out;
}

function nebularTable(lineWeight: (restUm: number) => number, contWeights: Float64Array) {
  if (studyLines) { const sum = studyLines.reduce((s, [um, share]) => s + share * lineWeight(um), 0); return LINE_SHARE.map((row, iz) => row.map((_, ia) => (HA_E[iz]?.[ia] ?? 0) * sum)); }
  return LINE_SHARE.map((row, iz) => row.map((lines, ia) => {
    let cont = 0;
    const spec = NEB_CONT[iz]![ia]!;
    for (let l = 0; l < contWeights.length; l++) cont += spec[l]! * contWeights[l]!;
    let line = 0;
    lines.forEach(([um, share], i) => { if (!nebularGroup || inGroup[i] === nebularGroup) line += share * lineWeight(um); });
    return (!nebularGroup && raw.grids.log10_age_yr[ia]! <= NEB_MAX_LOG_AGE ? cont : 0) + (HA_E[iz]?.[ia] ?? 0) * line;
  }));
}

/** No starlight is drawn blueward of this: hydrogen in the galaxy takes it (um). */
const LYMAN_LIMIT_UM = 0.0911267;

/** Rest-frame grid weights of a registered band at redshift z; what the band sees below the Lyman limit is dark. */
function bandGridWeights(bandId: string, redshiftZ: number) {
  const band = bands.get(bandId)!;
  const grid = SED_TABLE.scrubber.wavelength_um;
  const w = new Float64Array(grid.length);
  let j = 1;
  for (const [i, weight] of band.weights) {
    const rest = grid[i]! / (1 + redshiftZ);
    if (rest < LYMAN_LIMIT_UM) continue;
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
): { sc: number[][]; sn: number[][]; dd: number[][]; dp: number[][]; glow: number; kExt: number } {
  const band = bands.get(bandId);
  if (!band) throw new Error('Unknown filter ' + bandId);
  if (fspsOnly && raw.bands[bandId]) return bakedBandZ(raw.bands[bandId]!, redshiftZ);
  // One rule at every redshift: the filter shifted over the rest-frame spectra. Within 1 % of FSPS's own integrals
  // at their nine redshifts wherever the filter stays redward of 1000 A.
  const w = bandGridWeights(bandId, redshiftZ), out = integrateSed(w, bandGrainOptics(bandId, redshiftZ)?.k ??
    band.weights.reduce((k, [i, weight]) => k + weight * attenuationKLambda(SED_TABLE.scrubber.wavelength_um[i]! / (1 + redshiftZ)), 0));
  if (!fspsOnly) out.sn = nebularTable((um) => lineFilterWeight(bandId, um, redshiftZ), w);
  return out;
}

/** The frozen Python twin's tables (0 <= z <= 4), for the raw parity fixture only. */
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

/** Rest-frame AB flux ratios to solar-normalized SDSS r, for LF moments. */
export function stellarColourGrid() {
  return { g: interpBandZ('sdss.g', 0).sc, i: interpBandZ('sdss.i', 0).sc };
}

function scrubberBandTables(
  lamObsUm: number,
  redshiftZ: number,
  relBandwidth = 0.14,
): { sc: number[][]; sn: number[][]; dd: number[][]; dp: number[][]; glow: number; kExt: number } {
  return integrateSed(scrubberWeights(lamObsUm, redshiftZ, relBandwidth), attenuationKLambda(lamObsUm / (1 + redshiftZ)));
}

/** Rest-frame grid weights (sum 1) of the synthetic filter at an observed wavelength. */
function scrubberWeights(lamObsUm: number, redshiftZ: number, relBandwidth = 0.14): Float64Array {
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
    if (lamObsUm / (1 + redshiftZ) >= LYMAN_LIMIT_UM) w[bestIdx] = 1.0;
  } else {
    for (let l = 0; l < w.length; l++) w[l] = (w[l] ?? 0) / wSum;
  }
  return w;
}

/** The rest-frame filter of a custom channel at any wavelength, or null where a registered filter or film layer sets it. */
function customBand(obs: ObsState, c: number): Passband | null {
  if (obs.surveyPreset !== 'custom_lambda') return null;
  const b = channelBand(obs.bandWavelengthsUm[c]!, obs.bandWidths?.[c]);
  return { nu: b.nu.map((nu) => nu * (1 + obs.redshiftZ)), weight: b.weight };
}
/** The default filter well inside the spectral table keeps the table's own quadrature. */
const tableBand = (obs: ObsState, b: Passband, c: number) => obs.bandWidths?.[c] == null && inTable(b);

/**
 * Extinction over tau_V, albedo and g of a channel. Gas is counted at the
 * solar gas-to-dust ratio until the march carries it by radius.
 */
function channelExtinction(b: Passband): BandOptics {
  const t = channelTransport(b), gas = t.gas.atomic / TAU_V_PER_H, k = t.dust.k + gas;
  return { k, albedo: k > 0 ? t.dust.k * t.dust.albedo / k : 0, g: t.dust.g };
}

/** What each channel leaves out, for the interface and for exports. Registered filters lie inside the drawn range. */
export function channelNotes(obs: ObsState): (ChannelNote | null)[] {
  return [0, 1, 2].map((c) => { const b = customBand(obs, c); return b && channelNote(b, obs.redshiftZ); });
}

/**
 * Band averages at any wavelength. Inside the table: its spectra. Past 1 mm:
 * the same stars, ionised gas and dust carried on by their own laws, plus
 * spinning dust. Below 912 A the scene has no light to give, and says so
 * (channelNotes).
 */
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
    const x = Math.min(Math.max(Math.log(um / grid[0]!) / Math.log(grid[last]! / grid[0]!) * last, 0), last - 1e-9), j = Math.floor(x);
    w[j]! += q * (1 - (x - j)); w[j + 1]! += q * (x - j);
  });
  const dot = (v: number[]) => { let s = 0; for (let l = 0; l <= last; l++) s += w[l]! * v[l]!; return s; };
  const s = SED_TABLE.scrubber, edge = b.nu.length > 1 ? Math.log(b.nu[b.nu.length - 1]! / b.nu[0]!) / (b.nu.length - 1) / 2 : 0;
  // Samples sit mid-cell, so the band reaches half a cell past the end ones.
  const lo = b.nu[0]! * Math.exp(-Math.abs(edge)), hi = b.nu[b.nu.length - 1]! * Math.exp(Math.abs(edge)), dln = Math.abs(Math.log(hi / lo));
  // A line inside the band adds its flux over the band's width.
  const inside = (um: number) => { const nu = 2.99792458e14 / um; return dln > 0 && nu >= Math.min(lo, hi) && nu < Math.max(lo, hi); };
  const neb = nebularTable((um) => {
    if (!inside(um)) return 0;
    let k = 0;
    while (k < b.nu.length - 1 && Math.abs(Math.log(b.nu[k + 1]! * um / 2.99792458e14)) <= Math.abs(Math.log(b.nu[k]! * um / 2.99792458e14))) k++;
    return b.weight[k]! / total / (dln / b.nu.length);
  }, w);
  const dust = (t: number[][][]) => t.map((row) => row.map((v, u) => dot(v) + v[last]! * tail.dust[u]! + tail.spin[u]!));
  return {
    sc: s.star_cont.map((row) => row.map((v) => dot(v) + v[last]! * tail.star)),
    sn: neb.map((row, z) => row.map((v, a) => v + (raw.grids.log10_age_yr[a]! <= NEB_MAX_LOG_AGE ? NEB_CONT[z]![a]![last]! * tail.neb : 0))),
    dd: dust(s.dust_diff), dp: dust(s.dust_pdr), glow: dot(RED_GLOW_SED),
    kExt: channelExtinction(b).k,
  };
}

/** A custom channel: the table's quadrature for the default filter inside it, the general average otherwise. */
function customTables(obs: ObsState, c: number) {
  const b = customBand(obs, c);
  return b && !tableBand(obs, b, c) ? anyBandTables(b) : scrubberBandTables(obs.bandWavelengthsUm[c] ?? 0.55, obs.redshiftZ);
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
    glow: RED_GLOW_SED.reduce((t, v, l) => t + v * (w[l] ?? 0), 0),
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
  if (studyLines) return nebularTable(um => um > .6525 && um < .6625 ? .433927 / .0050488 : 0, new Float64Array(0));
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
    obs.bandWavelengthsUm.join(','), obs.bandWidths?.join(',') ?? '', obs.distanceMpc, obs.redshiftZ, bandRedshift(obs), obs.halphaNarrowbandWeight ?? '', ...obs.bandPalette ? [JSON.stringify(obs.bandPalette)] : []].join(':');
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
    displayWeightsRgb: obs.bandPalette?.length ? whiteOf(obs.bandPalette) : preset ? preset.bandIds.every((id, i) => id === obs.bandIds[i]) ? preset.displayWeightsRgb : VISIBLE_WEIGHTS : [0.88, 1.0, 1.18] as [number, number, number],
    displayGain: (preset ? preset.displayGain : 0.44) * (obs.displayGainMult ?? 1.0),
    luptonQ: obs.luptonQ ?? (preset ? preset.luptonQ : 8.5),
  };
}

/** The widths a custom observation gives its channels, for the bodies (engine/body/frame.ts Bands); undefined where it gives none, as on film. */
export function channelWidths(obs: ObsState): readonly (number | null)[] | undefined {
  const film = obs.presentMode === 1 && obs.filmDevice && obs.filmDevice !== 'telescope';
  return obs.surveyPreset === 'custom_lambda' && !film && obs.bandWidths?.some(w => w != null) ? [...obs.bandWidths] : undefined;
}

const CONE_SAMPLES = [0, 1, 2].map(i => coneSamples(i, CONE_PARTS));

/**
 * What each channel of the picture adds up, as compileBandLut does: observed wavelength (um) and weight of every continuum band. A cone of the eye is wide, and red and green
 * are small differences of two of them, so it stands as several wavelengths along its curve. Every other band is one.
 */
export function channelBands(obs: ObsState): [um: number, weight: number][][] {
  const display = obs.presentMode === 1, plain = resolveBandWavelengthsUm({ ...obs, presentMode: 2 });
  const stock = display && obs.filmDevice && obs.filmDevice !== 'telescope' ? filmDevice(obs.filmDevice).stock : undefined;
  const z = bandRedshift(obs);
  return plain.map((um, c) => {
    if (stock) return [[layerBasis(stock, c, SED_TABLE.scrubber.wavelength_um, z).restUm * (1 + z), 1]];
    const mix = display ? channelMixFor(obs)?.[c]?.filter(t => !t.nebularDeltaOnly) : undefined;
    const spread = (id: string, um: number, weight: number): [number, number][] => CONE_SAMPLES[coneOf(id)]?.map(([at, w]) => [at, w * weight]) ?? [[um, weight]];
    if (mix?.length) return mix.flatMap(t => spread(t.bandId, bands.get(t.bandId)?.effectiveWavelengthUm ?? um, t.weight));
    return spread(obs.surveyPreset === 'custom_lambda' ? '' : obs.bandIds[c] ?? '', um, 1);
  });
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
    const mixTerms = isDisplay && !stock ? channelMixFor(obs)?.[c] ?? null : null;

    // A channel that no band of a palette has a share in stays black.
    if (mixTerms && (mixTerms.length > 0 || obs.bandPalette)) {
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
      lut[offDd + 4 * c + 3] = tabs.reduce((t, x) => x.term.nebularDeltaOnly ? t : t + x.term.weight * x.t.glow, 0) * fluxScale;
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
      const layer = stock && layerBasis(stock,c,SED_TABLE.scrubber.wavelength_um,bandRedshift(obs));
      const tab = layer ? integrateSed(layer.weights,attenuationKLambda(layer.restUm)) :
        obs.surveyPreset !== 'custom_lambda' && bands.has(bid)
          ? interpBandZ(bid, bandRedshift(obs), fspsOnly)
          : customTables(obs, c);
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
      // The first three spare w of the diffuse dust rows: the red glow's flux per 1e6 L_sun, by channel.
      lut[offDd + 4 * c + 3] = tab.glow * fluxScale;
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

/**
 * The ideal view: a custom wavelength on the ideal camera. No beam and no
 * photon noise; each channel is exposed on its own, so a mix across regimes
 * shows all three. A beam or noise comes with an instrument instead.
 */
export const idealSpectralView = (obs: ObsState, cameraId: string) =>
  obs.surveyPreset === 'custom_lambda' && cameraId === 'ideal_space' && obs.presentMode === 1 &&
  (!obs.filmDevice || obs.filmDevice === 'telescope');

/**
 * 21 cm light of one hydrogen atom in each channel, nMgy: h nu A times the
 * 3/4 of atoms in the upper state (h nu << k T_s), over the passband's width.
 * Emission only: the line is treated as optically thin. Registered filters
 * lie in the infrared or shorter, where it is zero.
 */
export function hydrogenLineFlux(obs: ObsState): [number, number, number] {
  const perAtom = 0.75 * H * H21.nu * H21.A;
  const area = 4 * Math.PI * (Math.max(obs.distanceMpc, 1e-6) * 1e6 * PC) ** 2;
  return [0, 1, 2].map((c) => {
    const b = customBand(obs, c);
    return b ? (1 + obs.redshiftZ) * perAtom / area * lineResponse(b, H21.nu) / 3.631e-29 : 0;
  }) as [number, number, number];
}
/**
 * True when a custom channel sees through the dust (k under 0.1, past about
 * 2.5 um) and so draws the gas and dust themselves. The march then steps for
 * their light instead of skipping spans that hardly absorb.
 */
export const drawsClearGas = (obs: ObsState, kExt: readonly number[]) =>
  obs.surveyPreset === 'custom_lambda' && kExt.some((k) => k < 0.1);
/** Mean flux density (per Hz) in a band of a line of unit power at nu, for the passband's equal steps in ln nu. */
function lineResponse(b: Passband, nu: number) {
  const n = b.nu.length, step = n > 1 ? Math.abs(Math.log(b.nu[n - 1]! / b.nu[0]!)) / (n - 1) : 0;
  let k = 0;
  for (let i = 1; i < n; i++) if (Math.abs(Math.log(b.nu[i]! / nu)) < Math.abs(Math.log(b.nu[k]! / nu))) k = i;
  if (!step || Math.abs(Math.log(b.nu[k]! / nu)) > step / 2) return 0;
  return b.weight[k]! / b.weight.reduce((s, x) => s + x, 0) / step / nu;
}

/** Brightness of a typical disc in each channel: old stars, 5 % of young light with its gas, dust that absorbs 30 %, and 0.2 Msun of neutral hydrogen per Lsun. */
const HYDROGEN_PER_DISC = 0.2e6 * MSUN / M_H;
function discBrightness(lut: Float32Array, line: readonly number[] = [0, 0, 0]) {
  const z = SED_TABLE.grids.log10_z_solar.indexOf(0), at = (v: number) => SED_TABLE.grids.log10_age_yr.reduce((b, x, i, a) => Math.abs(x - v) < Math.abs(a[b]! - v) ? i : b, 0);
  const old = z * BAND_LUT_N_AGE + at(9.7), young = z * BAND_LUT_N_AGE + at(6.6), bol = SED_TABLE.grids.bol_uv_nir_per_lr_cont[z]![at(9.7)]!;
  const dust = 2 * BAND_LUT_N_UMIN + SED_TABLE.grids.log10_u_min.indexOf(0), o = BAND_LUT_HEADER_VEC4S;
  return [0, 1, 2].map((c) => 0.95 * lut[4 * (o + old) + c]! + 0.05 * (lut[4 * (o + young) + c]! + lut[4 * (o + BAND_LUT_N_STAR + young) + c]!) +
    0.3 * bol * lut[4 * (o + 2 * BAND_LUT_N_STAR + dust) + c]! + HYDROGEN_PER_DISC * line[c]!);
}
/** Per-channel exposure of the ideal view, relative to a disc in V; zero where the scene has no light to draw. */
export function channelExposure(lut: Float32Array, obs: ObsState): [number, number, number] {
  // A black body of the asked heat is then as bright in every channel as the Sun is in V.
  if (obs.bandWhiteK) { const sun = radiance(5772, .55); return obs.bandWavelengthsUm.map((um, c) => (obs.bandTint?.[c] ?? 1) * sun / Math.max(radiance(obs.bandWhiteK!, um), 1e-30 * sun)) as [number, number, number]; }
  const v = visualDisc * observedFluxScale(obs.distanceMpc, obs.redshiftZ);
  return discBrightness(lut, hydrogenLineFlux(obs)).map((s) => s > 0 ? v / s : 0) as [number, number, number];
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
    for (let c = 0; c < 4; c++) lut[offDd + 4 * i + c] = 0;
  }
  compiled.kExt = LINE_TAP_LINES.map((line) => attenuationKLambda(lineRestUm(line))) as [number, number, number];
  return compiled;
}

/**
 * The line packets of stored flows (engine/volume/flow.ts) in every band table: for each of the
 * four tables (the display's own, then displaySupplements in order), every spectrum of
 * FLOW_SPECTRA and each of its three groups, one vec4: the band flux of 1e6 L_sun of that group. The same filters, redshift and flux scale as
 * the stellar tables; it follows them in the band buffer (tile-cull-count.wgsl line_flux).
 */
const FLOW_KINDS = Object.values(FLOW_SPECTRA);
export const FLOW_LINE_VEC4S = 4 * 3 * FLOW_KINDS.length;
export function flowLineRows(obs: ObsState, tap = false): Float32Array<ArrayBuffer> {
  const out = new Float32Array(new ArrayBuffer(FLOW_LINE_VEC4S * 16));
  // A group's L_nu weight per 1e6 L_sun, over the table's unit (1e6 L_sun,r in L_nu).
  const unit = observedFluxScale(obs.distanceMpc, obs.redshiftZ) * 3.828e33 / (solarLnu * 2.99792458e14);
  const z = bandRedshift(obs);
  type Weight = (restUm: number) => number;
  const radio = flowSpectrumIndex('radio'), put = (table: number, c: number, weight: Weight) => FLOW_KINDS.forEach((groups, n) => groups.forEach((lines, k) => {
    if (n !== radio) out[4 * (3 * (FLOW_KINDS.length * table + n) + k) + c] = unit * lines.reduce((s, [um, share]) => s + share * um * weight(um), 0);
  }));
  // A continuum has L_nu at once: no width of a filter comes in. The unit's um is that of 1.4 GHz.
  const putRadio = (table: number, c: number, um: readonly (readonly [um: number, weight: number])[]) => { for (const [at, w] of um) radioWeights(at / (1 + z)).forEach((x, k) => { out[4 * (3 * (FLOW_KINDS.length * table + radio) + k) + c]! += unit * 299792.458 / 1.4 * w * x; }); };
  const synthetic = (um: number): Weight => gridLineWeight(scrubberWeights(um, z));
  const filter = (id: string, c: number): Weight => bands.has(id) ? um => lineFilterWeight(id, um, z) : synthetic(obs.bandWavelengthsUm[c] ?? .55);
  if (tap) {
    // Line taps: channel c is one Balmer line as a top-hat one unit of ln(lambda) wide.
    LINE_TAP_LINES.forEach((line, c) => put(0, c, um => Math.abs(um - lineRestUm(line)) < 5e-4 ? 1 : 0));
    return out;
  }
  const display = obs.presentMode === 1;
  const preset = obs.surveyPreset !== 'custom_lambda' && obs.surveyPreset !== 'custom_bands' ? SURVEY_PRESETS[obs.surveyPreset] : null;
  const stock = display && obs.filmDevice && obs.filmDevice !== 'telescope' ? filmDevice(obs.filmDevice).stock : undefined;
  const ha = display && !stock && preset?.halphaBandId ? obs.halphaNarrowbandWeight ?? preset.halphaNarrowbandWeight ?? 0 : 0;
  // The display's extra exposure of H-alpha and [N II] (displayLine).
  const extra: Weight = um => um > .654 && um < .659 ? ha * (preset?.halphaBandId === 'hst.acs.f658n' ? .433927 / .0050488 : lineFilterWeight(preset!.halphaBandId!, um, z)) : 0;
  for (let c = 0; c < 3; c++) {
    const mix = display && !stock ? channelMixFor(obs)?.[c] : undefined;
    const own: Weight = mix && (mix.length || obs.bandPalette) ? um => mix.reduce((s, t) => s + t.weight * filter(t.bandId, c)(um), 0) :
      stock ? gridLineWeight(layerBasis(stock, c, SED_TABLE.scrubber.wavelength_um, z).weights) :
      obs.surveyPreset !== 'custom_lambda' ? filter(obs.bandIds[c] ?? '', c) : synthetic(obs.bandWavelengthsUm[c] ?? .55);
    put(0, c, um => own(um) + (ha > 0 && NARROWBAND_DISPLAY[c] ? NARROWBAND_DISPLAY[c]! * extra(um) : 0));
  }
  if (display && !stock) channelMixFor(obs)?.forEach((terms, c) => terms.slice(1, 4).forEach((t, i) => { put(i + 1, c, um => t.weight * filter(t.bandId, c)(um)); putRadio(i + 1, c, [[bands.get(t.bandId)?.effectiveWavelengthUm ?? .55, t.weight]]); }));
  channelBands(obs).forEach((um, c) => putRadio(0, c, um));
  return out;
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

// A disc of 1e6 L_sun,r in V, in the table's unit.
const visualDisc = (() => {
  const obs = { surveyPreset: 'custom_lambda', bandIds: ['', '', ''], bandWavelengthsUm: [0.55, 0.55, 0.55], distanceMpc: 1, redshiftZ: 0, presentMode: 2 } as unknown as ObsState;
  return discBrightness(compileBandLut(obs).lut)[1]! / observedFluxScale(1, 0);
})();

// Each additional raster holds at most one filter per channel. Keep the
// display LUT intact for extinction, culling and exposure metering.
// The F658N line stays in the primary red channel (no separate layer): a
// layer re-deposits and re-marches the dust volume every frame.
export function displaySupplements(obs: ObsState) {
  const layers: { lut: Float32Array<ArrayBuffer>; wavelengths: number[]; narrow: boolean }[] = [];
  if (obs.presentMode !== 1) return layers;
  const mix = channelMixFor(obs);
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
    for (let i = 1; i < Math.min(1 + BAND_LAYERS, Math.max(...mix.map((channel) => channel.length))); i++)
      layer(
        mix.map((channel) => channel[i]),
        false,
      );
  return layers;
}

import { attenuationKLambda, haPerMillionLsunR, SED_TABLE } from './emission/stellar-spectra';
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
} from './band-table';
import { REGISTERED_BANDS } from './bands.gen';
import { SURVEY_PRESETS } from './survey-presets.gen';
import type { PhysicalCameraPresetId } from './instrument-ids.gen';
import { filmDevice, layerBasis } from './film-device';
import { BAND_LAYERS, channelMixFor, whiteOf } from './band-colours';
import type { DiffractionSpikeMode, SurveyPresetId } from '../types';
import { lineRestUm } from '../../../../core/physics/light/gas/recombination';
import { nebularLines } from '../physics/gas/light/nebula';
import { CONE_PARTS, coneOf, coneSamples } from '../../../../core/physics/light/filters/cones';
import { params as gasParams } from '../physics/data/params';
import { bandRedshift, bands, resolveBandWavelengthsUm, type BandObservation } from './observation';
import { youngLight } from './photometry';
import { NEBULA_LOG_AGE, NEB_LOG_U, type NebularGroup } from './emission/nebular';
import { displayLine, withNebularGroup, withStudyLines, interpBandZ, scrubberBandTables, customTables, integrateSed } from './passbands';

export * from './observation';
export * from './emission/red-glow';
export { NEBULA_LOG_AGE } from './emission/nebular';
export { channelGrainOptics } from './photometry';
export { attenuationKLambda, haPerMillionLsunR, visualContinuum } from './emission/stellar-spectra';
export { BAND_LUT_HEADER_VEC4S, BAND_LUT_N_AGE, BAND_LUT_N_STAR, BAND_LUT_TOTAL_VEC4S, REGISTERED_BANDS, SURVEY_PRESETS };

type BuiltinSurveyId = Exclude<SurveyPresetId, 'custom_lambda' | 'custom_bands'>;

export interface SurveyBandMixTerm {
  bandId: string;
  weight: number;
  nebularDeltaOnly?: boolean;
}

export interface SurveyPresetConfig {
  id: BuiltinSurveyId;
  camera: PhysicalCameraPresetId;
  bandCameras?: Record<string, PhysicalCameraPresetId>;
  stretch?: 'sdss_rgb';
  stackCount?: number;
  halphaBandId?: string;
  label: string;
  bandIds: [string, string, string];
  bandLabels: [string, string, string];
  wavelengthsUm: [number, number, number];
  displayWeightsRgb: [number, number, number];
  displayGain: number;
  /** Lupton et al. (2004) asinh dynamic-range softening parameter Q for this survey's contrast regime. */
  luptonQ: number;
  defaultSpikeMode: DiffractionSpikeMode;
  halphaNarrowbandWeight?: number;
  channelMix?: [SurveyBandMixTerm[], SurveyBandMixTerm[], SurveyBandMixTerm[]];
  description: string;
  noiseFootprint?: number;
}

export function observedFluxScale(distanceMpc: number, redshiftZ: number): number {
  const d2 = Math.max(distanceMpc * distanceMpc, 1e-12);
  return ((1.0 + redshiftZ) * SED_TABLE.units.lum_1e6_lsun_r_to_nmgy_mpc2) / d2;
}

// source: Young gas at log age 6.3 and solar metallicity, normalized to 1e6 solar r luminosities.
export function nebularGroupLight(obs: BandObservation): Float32Array {
  const rowOf = (group: NebularGroup) => withNebularGroup(group, () => youngLight(compileBandLut(obs).lut));
  const all = rowOf(null), none = rowOf('none'), high = rowOf('high'), low = rowOf('low'), rim = rowOf('rim');
  const out = new Float32Array(16);
  for (let c = 0; c < 3; c++) {
    const h = high.gas[c]! - none.gas[c]!, l = low.gas[c]! - none.gas[c]!, r = rim.gas[c]! - none.gas[c]!;
    out[c] = h; out[4 + c] = all.gas[c]! - h - l - r; out[4 * c + 3] = r; out[8 + c] = l; out[12 + c] = all.stars[c]!;
  }
  return out;
}
export function nebulaUnit(): [number, number, number] {
  const l = nebularLines({ q: 1, log10U: NEB_LOG_U, oh: gasParams.solarOH, ageYr: 10 ** NEBULA_LOG_AGE, neCm3: 10 }), ha = haPerMillionLsunR(NEBULA_LOG_AGE, 0);
  return [ha * l.OIII5007 / l.Ha, ha, ha * l.NII6584 / l.Ha];
}

export function studyLight(channels: readonly { at: readonly (readonly [number, number])[] }[], tables: () => Float32Array[]): Float32Array[] {
  const unit = lineRestUm('Ha'), out: Float32Array[] = [];
  channels.forEach((c, i) => {
    const lines = c.at.map(([um, share]) => [um, share * um / unit] as const);
    withStudyLines(lines, () => tables().forEach((t, b) => {
      (out[b] ??= new Float32Array(3 * channels.length)).set(youngLight(t).gas, 3 * i);
    }));
  });
  return out;
}

export interface CompiledBandLut {
  // source: Python compile_band_lut, 331 rows of four float32 values.
  lut: Float32Array<ArrayBuffer>;
  kExt: [number, number, number];
  displayWeightsRgb: [number, number, number];
  displayGain: number;
  luptonQ: number;
}

export const NARROWBAND_DISPLAY = [1, 0, 0] as const;

export function transportKey(obs: BandObservation): string {
  return [obs.filmDevice ?? '', obs.presentMode, obs.surveyPreset, obs.bandIds.join(','),
  obs.bandWavelengthsUm.join(','), obs.bandWidths?.join(',') ?? '', obs.distanceMpc, obs.redshiftZ,
  bandRedshift(obs), obs.halphaNarrowbandWeight ?? '', ...obs.bandPalette ? [JSON.stringify(obs.bandPalette)] : []].join(
    ':');
}

export const VISIBLE_WEIGHTS: [number, number, number] = [.828, 1.009, 1.291];

export function displayStretch(obs: BandObservation) {
  const preset = obs.surveyPreset !== 'custom_lambda' && obs.surveyPreset !== 'custom_bands'
    ? SURVEY_PRESETS[obs.surveyPreset] : null;
  return {
    displayWeightsRgb: obs.bandPalette?.length
      ? whiteOf(obs.bandPalette)
      : preset
        ? preset.bandIds.every((id, i) => id === obs.bandIds[i])
          ? preset.displayWeightsRgb
          : VISIBLE_WEIGHTS
        : [0.88, 1.0, 1.18] as [number, number, number],
    displayGain: (preset ? preset.displayGain : 0.44) * (obs.displayGainMult ?? 1.0),
    luptonQ: obs.luptonQ ?? (preset ? preset.luptonQ : 8.5),
  };
}

export function channelWidths(obs: BandObservation): readonly (number | null)[] | undefined {
  const film = obs.presentMode === 1 && obs.filmDevice && obs.filmDevice !== 'telescope';
  return obs.surveyPreset === 'custom_lambda' && !film && obs.bandWidths?.some(w => w != null) ? [...obs.bandWidths] : undefined;
}

const CONE_SAMPLES = [0, 1, 2].map(i => coneSamples(i, CONE_PARTS));

export function channelBands(obs: BandObservation): [um: number, weight: number][][] {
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

export function compileBandLut(obs: BandObservation, fspsOnly = false): CompiledBandLut {
  const fluxScale = observedFluxScale(obs.distanceMpc, obs.redshiftZ);
  const lut = new Float32Array(new ArrayBuffer(BAND_LUT_TOTAL_VEC4S * 4 * 4));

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

      const haMult = NARROWBAND_DISPLAY[c]! * halphaWeight;

      for (let iz = 0; iz < BAND_LUT_N_Z; iz++) {
        for (let ia = 0; ia < BAND_LUT_N_AGE; ia++) {
          const idx = (iz * BAND_LUT_N_AGE + ia) * 4;
          const extraHa = haSn ? haMult * (haSn[iz]?.[ia] ?? 0) : 0;
          lut[offSc + idx + c] = (tab.sc[iz]?.[ia] ?? 0) * fluxScale;
          lut[offSn + idx + c] = ((tab.sn[iz]?.[ia] ?? 0) + extraHa) * fluxScale;
        }
      }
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

export function displaySupplements(obs: BandObservation) {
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

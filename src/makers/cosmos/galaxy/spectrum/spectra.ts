import * as det from '../../../../core/math/det';
import { haPerMillionLsunR, SED_TABLE } from './emission/stellar-spectra';
import {
  BAND_LUT_HEADER_VEC4S,
  BAND_LUT_N_AGE,
  BAND_LUT_N_STAR,
  BAND_LUT_TOTAL_VEC4S,
} from './band-table';
import { REGISTERED_BANDS } from './bands.gen';
import { SURVEY_PRESETS } from './survey-presets.gen';
import type { PhysicalCameraPresetId } from './instrument-ids.gen';
import { filmDevice, layerBasis } from './film-device';
import { BAND_LAYERS, channelMixFor } from './band-colours';
import type { DiffractionSpikeMode, SurveyPresetId } from '../types';
import { lineRestUm } from '../../../../core/physics/light/gas/recombination';
import { nebularLines } from '../physics/gas/light/nebula';
import { params as gasParams } from '../physics/data/params';
import { bandRedshift, bands, type BandObservation } from './observation';
import { youngLight } from './photometry';
import { NEBULA_LOG_AGE, NEB_LOG_U, type NebularGroup } from './emission/nebular';
import { displayLine, withNebularGroup, withStudyLines, interpBandZ, scrubberBandTables } from './passbands';
import { channelBands as bandsFor, compileBandLut as compile, observedFluxScale, type CompiledBandLut, type LayerResponse } from './transport';

export { channelWidths, displayStretch, NARROWBAND_DISPLAY, observedFluxScale, transportKey } from './transport';
export type { CompiledBandLut } from './transport';

export * from './observation';
export * from './emission/red-glow';
export { NEBULA_LOG_AGE } from './emission/nebular';
export { channelGrainOptics } from './photometry';
export { attenuationKLambda, haPerMillionLsunR } from './emission/stellar-spectra';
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
  const l = nebularLines({ q: 1, log10U: NEB_LOG_U, oh: gasParams.solarOH, ageYr: det.pow10(NEBULA_LOG_AGE), neCm3: 10 }), ha = haPerMillionLsunR(NEBULA_LOG_AGE, 0);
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

function filmResponse(obs: BandObservation): LayerResponse | undefined {
  if (obs.presentMode !== 1 || !obs.filmDevice || obs.filmDevice === 'telescope') return undefined;
  const { stock } = filmDevice(obs.filmDevice);
  return (channel, redshiftZ) => layerBasis(stock, channel, SED_TABLE.scrubber.wavelength_um, redshiftZ);
}

export function channelBands(obs: BandObservation): [um: number, weight: number][][] {
  return bandsFor(obs, filmResponse(obs));
}

export function compileBandLut(obs: BandObservation, fspsOnly = false): CompiledBandLut {
  return compile(obs, fspsOnly, filmResponse(obs));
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

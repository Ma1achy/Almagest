import { attenuationKLambda, SED_TABLE } from './emission/stellar-spectra';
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
import { SURVEY_PRESETS } from './survey-presets.gen';
import { channelMixFor, whiteOf } from './band-colours';
import { CONE_PARTS, coneOf, coneSamples } from '../../../../core/physics/light/filters/cones';
import { bandRedshift, bands, resolveBandWavelengthsUm, type BandObservation } from './observation';
import { displayLine, interpBandZ, scrubberBandTables, customTables, integrateSed } from './passbands';

export type LayerResponse = (channel: number, redshiftZ: number) => { restUm: number; weights: Float64Array };

export function observedFluxScale(distanceMpc: number, redshiftZ: number): number {
  const d2 = Math.max(distanceMpc * distanceMpc, 1e-12);
  return ((1.0 + redshiftZ) * SED_TABLE.units.lum_1e6_lsun_r_to_nmgy_mpc2) / d2;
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

const VISIBLE_WEIGHTS: [number, number, number] = [.828, 1.009, 1.291];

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

export function channelBands(obs: BandObservation, response?: LayerResponse): [um: number, weight: number][][] {
  const display = obs.presentMode === 1, plain = resolveBandWavelengthsUm({ ...obs, presentMode: 2 });
  const z = bandRedshift(obs);
  return plain.map((um, c) => {
    if (response) return [[response(c, z).restUm * (1 + z), 1]];
    const mix = display ? channelMixFor(obs)?.[c]?.filter(t => !t.nebularDeltaOnly) : undefined;
    const spread = (id: string, um: number, weight: number): [number, number][] => CONE_SAMPLES[coneOf(id)]?.map(([at, w]) => [at, w * weight]) ?? [[um, weight]];
    if (mix?.length) return mix.flatMap(t => spread(t.bandId, bands.get(t.bandId)?.effectiveWavelengthUm ?? um, t.weight));
    return spread(obs.surveyPreset === 'custom_lambda' ? '' : obs.bandIds[c] ?? '', um, 1);
  });
}

export function compileBandLut(obs: BandObservation, fspsOnly = false, response?: LayerResponse): CompiledBandLut {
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

  const halphaWeight = isDisplay && !response
    ? (obs.halphaNarrowbandWeight ?? preset?.halphaNarrowbandWeight ?? 0)
    : 0;
  const haSn =
    halphaWeight > 0 && preset?.halphaBandId
      ? displayLine(preset.halphaBandId, bandRedshift(obs))
      : null;

  for (let c = 0; c < 3; c++) {
    const mixTerms = isDisplay && !response ? channelMixFor(obs)?.[c] ?? null : null;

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
      const layer = response?.(c, bandRedshift(obs));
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

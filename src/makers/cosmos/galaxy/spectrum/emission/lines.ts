import * as det from '../../../../../core/math/det';
import { lightSpeedKmS, lightSpeedUmS, solarLuminosityErgS } from '../../../../../core/physics/constants';
import { attenuationKLambda, integratedBlend, scrubberWeights, SED_TABLE, solarLnu } from './stellar-spectra';
import { BAND_LUT_HEADER_VEC4S, BAND_LUT_N_Z, BAND_LUT_N_AGE, BAND_LUT_N_STAR, BAND_LUT_N_UMIN, BAND_LUT_N_DUST } from '../band-table';
import { SURVEY_PRESETS } from '../survey-presets.gen';
import { filmDevice, layerBasis } from '../film-device';
import { radiance } from '../../../../../core/physics/light/planck';
import { channelMixFor } from '../band-colours';
import { caseBPerPhoton, lineRestUm } from '../../../../../core/physics/light/gas/recombination';
import { FLOW_SPECTRA, flowSpectrumIndex, radioWeights } from '../../physics/gas/flow/spectra';
import { lineFilterWeight } from '../../../../../core/physics/light/gas/recombination';
import { type Passband } from '../../physics/spectrum/band';
import { H, M_H, MSUN, PC } from '../../../../../core/physics/light/spectrum/domain';
import { H21 } from '../../../../../core/physics/light/gas/lines';
import {
  type BandObservation,
  bands,
  bandRedshift,
  observedFluxScale,
  type CompiledBandLut,
  NARROWBAND_DISPLAY,
  channelBands,
  compileBandLut,
} from '../spectra';
import { gridLineWeight, customBand } from '../passbands';

export const idealSpectralView = (obs: BandObservation, cameraId: string) =>
  obs.surveyPreset === 'custom_lambda' && cameraId === 'ideal_space' && obs.presentMode === 1 &&
  (!obs.filmDevice || obs.filmDevice === 'telescope');

// source: Optically thin 21 cm emission h ν A per upper-state atom, upper-state fraction 3/4 for h ν ≪ k T_s.
export function hydrogenLineFlux(obs: BandObservation): [number, number, number] {
  const perAtom = 0.75 * H * H21.nu * H21.A;
  const area = 4 * Math.PI * det.whole((Math.max(obs.distanceMpc, 1e-6) * 1e6 * PC), 2);
  return [0, 1, 2].map((c) => {
    const b = customBand(obs, c);
    return b ? (1 + obs.redshiftZ) * perAtom / area * lineResponse(b, H21.nu) / 3.631e-29 : 0;
  }) as [number, number, number];
}
export const drawsClearGas = (obs: BandObservation, kExt: readonly number[]) =>
  obs.surveyPreset === 'custom_lambda' && kExt.some((k) => k < 0.1);
function lineResponse(b: Passband, nu: number) {
  const n = b.nu.length, step = n > 1 ? Math.abs(det.log(b.nu[n - 1]! / b.nu[0]!)) / (n - 1) : 0;
  let k = 0;
  for (let i = 1; i < n; i++) if (Math.abs(det.log(b.nu[i]! / nu)) < Math.abs(det.log(b.nu[k]! / nu))) k = i;
  if (!step || Math.abs(det.log(b.nu[k]! / nu)) > step / 2) return 0;
  return b.weight[k]! / b.weight.reduce((s, x) => s + x, 0) / step / nu;
}

const HYDROGEN_PER_DISC = 0.2e6 * MSUN / M_H;
export function discBrightness(lut: Float32Array, line: readonly number[] = [0, 0, 0]) {
  const z = SED_TABLE.grids.log10_z_solar.indexOf(0), at = (v: number) => SED_TABLE.grids.log10_age_yr.reduce((b, x, i, a) => Math.abs(x - v) < Math.abs(a[b]! - v) ? i : b, 0);
  const old = z * BAND_LUT_N_AGE + at(9.7), young = z * BAND_LUT_N_AGE + at(6.6), bol = SED_TABLE.grids.bol_uv_nir_per_lr_cont[z]![at(9.7)]!;
  const dust = 2 * BAND_LUT_N_UMIN + SED_TABLE.grids.log10_u_min.indexOf(0), o = BAND_LUT_HEADER_VEC4S;
  return [0, 1, 2].map((c) => 0.95 * lut[4 * (o + old) + c]! + 0.05 * (lut[4 * (o + young) + c]! + lut[4 * (o + BAND_LUT_N_STAR + young) + c]!) +
    0.3 * bol * lut[4 * (o + 2 * BAND_LUT_N_STAR + dust) + c]! + HYDROGEN_PER_DISC * line[c]!);
}
const visualDisc = (() => {
  const obs: BandObservation = { surveyPreset: 'custom_lambda', bandIds: ['', '', ''], bandWavelengthsUm: [0.55, 0.55, 0.55], distanceMpc: 1, redshiftZ: 0, presentMode: 2 };
  return discBrightness(compileBandLut(obs).lut)[1]! / observedFluxScale(1, 0);
})();

export function channelExposure(lut: Float32Array, obs: BandObservation): [number, number, number] {
  if (obs.bandWhiteK) {
    const sun = radiance(5772, .55);
    return obs.bandWavelengthsUm.map((um, c) => (obs.bandTint?.[c] ?? 1) * sun / Math.max(radiance(obs.bandWhiteK!, um), 1e-30 * sun)) as [number, number, number];
  }
  const v = visualDisc * observedFluxScale(obs.distanceMpc, obs.redshiftZ);
  return discBrightness(lut, hydrogenLineFlux(obs)).map((s) => s > 0 ? v / s : 0) as [number, number, number];
}

export const LINE_TAP_LINES = ['Ha', 'Hb', 'Hg'] as const;

// source: Storey & Hummer (10^4 K, 100 cm^-3)
export function compileLineTapLut(obs: BandObservation): CompiledBandLut {
  const compiled = compileBandLut(obs);
  const lut = compiled.lut;
  const fluxScale = observedFluxScale(obs.distanceMpc, obs.redshiftZ);
  const ha = integratedBlend(1);
  const offSc = BAND_LUT_HEADER_VEC4S * 4;
  const offSn = (BAND_LUT_HEADER_VEC4S + BAND_LUT_N_STAR) * 4;
  const offDd = (BAND_LUT_HEADER_VEC4S + 2 * BAND_LUT_N_STAR) * 4;
  const haUm = lineRestUm('Ha');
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

// source: line_flux in tile-cull-count.wgsl, one vec4 per flow group in each band table.
const FLOW_KINDS = Object.values(FLOW_SPECTRA);
export const FLOW_LINE_VEC4S = 4 * 3 * FLOW_KINDS.length;
export function flowLineRows(obs: BandObservation, tap = false): Float32Array<ArrayBuffer> {
  const out = new Float32Array(new ArrayBuffer(FLOW_LINE_VEC4S * 16));
  const unit = observedFluxScale(obs.distanceMpc, obs.redshiftZ) * solarLuminosityErgS / (solarLnu * lightSpeedUmS);
  const z = bandRedshift(obs);
  type Weight = (restUm: number) => number;
  const radio = flowSpectrumIndex('radio'), put = (table: number, c: number, weight: Weight) => FLOW_KINDS.forEach((groups, n) => groups.forEach((lines, k) => {
    if (n !== radio) out[4 * (3 * (FLOW_KINDS.length * table + n) + k) + c] = unit * lines.reduce((s, [um, share]) => s + share * um * weight(um), 0);
  }));
  const putRadio = (table: number, c: number, um: readonly (readonly [um: number, weight: number])[]) => {
    for (const [at, w] of um) radioWeights(at / (1 + z)).forEach((x, k) => {
      out[4 * (3 * (FLOW_KINDS.length * table + radio) + k) + c]! += unit * lightSpeedKmS / 1.4 * w * x;
    });
  };
  const synthetic = (um: number): Weight => gridLineWeight(scrubberWeights(um, z));
  const filter = (id: string, c: number): Weight => bands.has(id) ? um => lineFilterWeight(id, um, z) : synthetic(obs.bandWavelengthsUm[c] ?? .55);
  if (tap) {
    LINE_TAP_LINES.forEach((line, c) => put(0, c, um => Math.abs(um - lineRestUm(line)) < 5e-4 ? 1 : 0));
    return out;
  }
  const display = obs.presentMode === 1;
  const preset = obs.surveyPreset !== 'custom_lambda' && obs.surveyPreset !== 'custom_bands' ? SURVEY_PRESETS[obs.surveyPreset] : null;
  const stock = display && obs.filmDevice && obs.filmDevice !== 'telescope' ? filmDevice(obs.filmDevice).stock : undefined;
  const ha = display && !stock && preset?.halphaBandId ? obs.halphaNarrowbandWeight ?? preset.halphaNarrowbandWeight ?? 0 : 0;
  const extra: Weight = um => um > .654 && um < .659 ? ha * (preset?.halphaBandId === 'hst.acs.f658n' ? .433927 / .0050488 : lineFilterWeight(preset!.halphaBandId!, um, z)) : 0;
  for (let c = 0; c < 3; c++) {
    const mix = display && !stock ? channelMixFor(obs)?.[c] : undefined;
    const own: Weight = mix && (mix.length || obs.bandPalette) ? um => mix.reduce((s, t) => s + t.weight * filter(t.bandId, c)(um), 0) :
      stock ? gridLineWeight(layerBasis(stock, c, SED_TABLE.scrubber.wavelength_um, z).weights) :
      obs.surveyPreset !== 'custom_lambda' ? filter(obs.bandIds[c] ?? '', c) : synthetic(obs.bandWavelengthsUm[c] ?? .55);
    put(0, c, um => own(um) + (ha > 0 && NARROWBAND_DISPLAY[c] ? NARROWBAND_DISPLAY[c]! * extra(um) : 0));
  }
  if (display && !stock) channelMixFor(obs)?.forEach((terms, c) => terms.slice(1, 4).forEach((t, i) => {
    put(i + 1, c, um => t.weight * filter(t.bandId, c)(um));
    putRadio(i + 1, c, [[bands.get(t.bandId)?.effectiveWavelengthUm ?? .55, t.weight]]);
  }));
  channelBands(obs).forEach((um, c) => putRadio(0, c, um));
  return out;
}

export function lineTapWavelengthsUm(redshiftZ: number): [number, number, number] {
  return LINE_TAP_LINES.map((line) => lineRestUm(line) * (1 + redshiftZ)) as [number, number, number];
}

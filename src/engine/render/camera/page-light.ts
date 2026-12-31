import { lightSpeedUmS } from '../../../core/physics/constants';
import { CONE_XYZ, coneOf } from '../../../core/physics/light/filters/cones';
import { W_M2_HZ_PER_NMGY } from '../../../core/physics/light/planck';
import type { ObsState } from '../../../makers/cosmos/galaxy/obs';
import { SURVEY_PRESETS } from '../../../makers/cosmos/galaxy/spectrum/spectra';
import type { Channels } from '../picture/bands';
import { DEFAULT_VISIBLE_BANDS, PHOTOPIC_LM_PER_W, type LightBand } from './capture/input';
import type { InstrumentRecord } from './capture/records';
import { makeDefaultObs } from './defaults';
import { installLook } from './graph/ideal';
import { hardware } from './graph/hardware';
import { lookMatrix } from './graph/looks';
import type { Projection3 } from './picture-layout';

const inColour = ({ medium, tone }: InstrumentRecord) => medium.kind === 'eye' || (medium.kind === 'digital' && (tone.kind === 'natural' || tone.kind === 'look'));

export function lightAsked(record: InstrumentRecord, page: ObsState | undefined): ObsState {
  const asked: ObsState = { ...makeDefaultObs(), ...page };
  if (inColour(record)) {
    installLook(asked, 'eye');
    return asked;
  }
  Object.assign(asked, { look: undefined, showAtRest: undefined, presentMode: 2, filmDevice: undefined, bandPalette: undefined, halphaNarrowbandWeight: 0, redshiftZ: 0 });
  const { survey } = record;
  if (survey && survey !== 'custom_bands' && survey !== 'custom_lambda') {
    const { id, bandIds, wavelengthsUm, bandLabels } = SURVEY_PRESETS[survey];
    return Object.assign(asked, { surveyPreset: id, bandIds: [...bandIds], bandWavelengthsUm: [...wavelengthsUm], bandLabels: [...bandLabels] });
  }
  if (record.bandWavelengthsUm) return Object.assign(asked, { surveyPreset: 'custom_lambda', bandWavelengthsUm: [...record.bandWavelengthsUm] });
  return Object.assign(asked, { bandIds: [...hardware.human_eye], bandWavelengthsUm: DEFAULT_VISIBLE_BANDS.map(({ wavelengthUm }) => wavelengthUm) });
}

const throughCones = ({ filters }: Channels['bands']) => !!filters?.every(({ id }) => coneOf(id) >= 0);

export function lightBands({ bands, wm2PerNmgy }: Channels): readonly LightBand[] {
  if (throughCones(bands)) return DEFAULT_VISIBLE_BANDS;
  return bands.channels.map((samples, channel) => {
    const sum = samples.reduce((total, [, weight]) => total + weight, 0), wavelengthUm = samples.reduce((total, [um, weight]) => total + um * weight, 0) / sum;
    return { id: `channel ${channel}`, wavelengthUm, fractionalBandwidth: (wm2PerNmgy[channel]! / W_M2_HZ_PER_NMGY) * (wavelengthUm / lightSpeedUmS) };
  });
}

// source: luminance of three cone channels, 683 lm/W over their CIE 1931 colour; a channel holds the mean of the light per hertz, and d nu = c / wavelength d ln wavelength
export const CD_PER_NMGY_SR = PHOTOPIC_LM_PER_W * lightSpeedUmS * W_M2_HZ_PER_NMGY * CONE_XYZ[1]!.reduce((sum, share) => sum + share, 0);

export function coneProjection({ bands, wm2PerNmgy }: Channels, { tone, medium }: InstrumentRecord): Projection3 | undefined {
  if (!throughCones(bands) || medium.kind === 'film') return undefined;
  const kelvin = tone.kind === 'eye-vision' ? tone.photopicWhiteKelvin : tone.kind === 'natural' || tone.kind === 'look' ? tone.whiteKelvin : 5772;
  const rows = lookMatrix(kelvin), at = (row: number, c: number) => (rows[row]![c]! * CD_PER_NMGY_SR) / wm2PerNmgy[c]!;
  return [at(0, 0), at(0, 1), at(0, 2), at(1, 0), at(1, 1), at(1, 2), at(2, 0), at(2, 1), at(2, 2)];
}

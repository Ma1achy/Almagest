import { lightSpeedUmS } from '../../../core/physics/constants';
import { CONE_XYZ, throughCones } from '../../../core/physics/light/filters/cones';
import { observer } from '../../../core/physics/light/cie';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { responseAt, responseWindows } from '../../../core/physics/light/filters/windows';
import { planckHz, planckUm, W_M2_HZ_PER_NMGY } from '../../../core/physics/light/planck';
import { integrateBandWatts } from '../../../core/physics/light/spectrum/bands';
import type { ObsState } from '../../../makers/cosmos/galaxy/obs';
import { filmDevice, layerResponse, type FilmId } from '../../../makers/cosmos/galaxy/spectrum/film-device';
import { SURVEY_PRESETS } from '../../../makers/cosmos/galaxy/spectrum/spectra';
import type { Channels } from '../picture/bands';
import { DEFAULT_VISIBLE_BANDS, PHOTOPIC_LM_PER_W, type LightBand } from './capture/input';
import type { InstrumentRecord } from './capture/records';
import { makeDefaultObs } from './defaults';
import { installLook } from './graph/ideal';
import { hardware } from './graph/hardware';
import { lookMatrix } from './graph/white';
import type { Projection3 } from './picture-layout';

const inColour = ({ medium, tone }: InstrumentRecord) => medium.kind === 'eye' || (medium.kind === 'digital' && (tone.kind === 'natural' || tone.kind === 'look'));

function layerFilters(id: FilmId) {
  const { stock } = filmDevice(id);
  return [0, 1, 2].map(layer => {
    const response = layerResponse(stock, layer), { um, t } = response, sum = t.reduce((a, b) => a + b, 0);
    return { id: `${stock.id}.${layer}`, centreUm: um.reduce((a, x, i) => a + x * t[i]!, 0) / sum, windows: responseWindows(response, rest => responseAt(response, rest)) };
  });
}

export function lightAsked(record: InstrumentRecord, page: ObsState | undefined): ObsState & Pick<Bands, 'filters'> {
  const asked: ObsState = { ...makeDefaultObs(), ...page };
  if (inColour(record)) {
    installLook(asked, 'eye');
    return asked;
  }
  Object.assign(asked, { look: undefined, showAtRest: undefined, presentMode: 2, filmDevice: undefined, bandPalette: undefined, halphaNarrowbandWeight: 0, redshiftZ: 0 });
  if (record.medium.kind === 'film') {
    const filters = layerFilters(record.medium.stockId);
    return Object.assign(asked, { surveyPreset: 'custom_lambda', bandWavelengthsUm: filters.map(({ centreUm }) => centreUm), filters });
  }
  const { survey } = record;
  if (survey && survey !== 'custom_bands' && survey !== 'custom_lambda') {
    const { id, bandIds, wavelengthsUm, bandLabels } = SURVEY_PRESETS[survey];
    return Object.assign(asked, { surveyPreset: id, bandIds: [...bandIds], bandWavelengthsUm: [...wavelengthsUm], bandLabels: [...bandLabels] });
  }
  if (record.bandWavelengthsUm) return Object.assign(asked, { surveyPreset: 'custom_lambda', bandWavelengthsUm: [...record.bandWavelengthsUm] });
  return Object.assign(asked, { bandIds: [...hardware.human_eye], bandWavelengthsUm: DEFAULT_VISIBLE_BANDS.map(({ wavelengthUm }) => wavelengthUm) });
}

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

// source: the light at which a film is balanced, a black body of its kelvin, gives each layer the exposure of its own luminance
export function filmProjection({ windows }: Channels, { medium }: InstrumentRecord): Projection3 | undefined {
  if (medium.kind !== 'film') return undefined;
  const { kelvin } = medium, lit: [number, number, number] = [0, 0, 0];
  for (const { band, weight, channel } of windows) lit[channel]! += weight * integrateBandWatts(band, nu => planckHz(nu, kelvin)).watts;
  let cd = 0;
  for (let nm = 360; nm <= 830; nm++) cd += PHOTOPIC_LM_PER_W * observer(nm)[1] * planckUm(nm / 1000, kelvin) / 1000;
  return [cd / lit[0], 0, 0, 0, cd / lit[1], 0, 0, 0, cd / lit[2]];
}

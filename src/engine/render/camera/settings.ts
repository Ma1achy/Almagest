import type { CameraState } from './flight/state';
import type { ChannelChoice } from './channel-choice';
import type { LinearReadback, LinearReadbackOptions } from './readback';
import { bindCamera, instrumentFor } from './state';
import { leadBands, paletteProblems, type BandColour } from '../../../makers/cosmos/galaxy/spectrum/band-colours';
import type { SurveyPresetId } from '../../../makers/cosmos/galaxy/spectrum/instrument-ids.gen';
import { CENTRE_UM, channelBand, wavelengthLabel } from '../../../makers/cosmos/galaxy/physics/spectrum/passband';
import { REGISTERED_BANDS, SURVEY_PRESETS } from '../../../makers/cosmos/galaxy/spectrum/spectra';
import type { ProceduralGalaxyParams } from '../../../makers/cosmos/galaxy/types';
import type { ObsState } from '../../../makers/cosmos/galaxy/obs';

export interface CameraSettings {
  readonly camera: CameraState;
  readonly obs: ObsState;
  applySurveyPreset(pid: SurveyPresetId): void;
  applyContinuousWavelength(centerUm: number): number;
  customBands: [string, string, string];
  syncInstrument(): void;
  readback(options?: LinearReadbackOptions): Promise<LinearReadback>;
}

export function continuousWavelengthTriplet(centerUm: number): [number, number, number] {
  return [
    centerUm * 1.22,
    centerUm,
    centerUm / 1.22,
  ];
}

export function syncInstrument(camera: CameraState, params: ProceduralGalaxyParams, obs: ObsState): void {
  if (camera.deviceId !== instrumentFor(obs).presetId) bindCamera(camera, params, obs);
}

export function applySurveyPreset(state: { readonly obs: ObsState; customBands: [string, string, string] }, pid: SurveyPresetId): void {
  const obs = state.obs;
  delete obs.pressProcessing;
  delete obs.look;
  delete obs.showAtRest;
  obs.surveyPreset = pid;
  delete obs.bandPalette;
  delete obs.bandWhiteK; delete obs.bandTint;
  delete obs.gainEPerAdu;
  delete obs.surveyReplay;
  if (pid !== 'custom_lambda' && pid !== 'custom_bands') {
    const s = SURVEY_PRESETS[pid];
    obs.bandIds = [...s.bandIds] as [string, string, string];
    obs.bandWavelengthsUm = [...s.wavelengthsUm] as [number, number, number];
    obs.bandLabels = [...s.bandLabels] as [string, string, string];
    obs.halphaNarrowbandWeight = s.halphaNarrowbandWeight ?? 0;
    obs.luptonQ = s.luptonQ ?? 6.2;
    obs.meteringMode = 'matrix';
    obs.cameraPreset = undefined;
    obs.exposureProgram = 'Auto';
    obs.autoExposure = false;
    obs.surveyStretch = true;
    obs.iso = undefined;
    if (pid === 'alexa65_rgb') {
      obs.exposureProgram = 'Auto';
      obs.iso = 800;
      obs.surveyStretch = undefined;
      obs.autoExposure = false;
    }
    obs.apertureDiameterM = undefined;
    obs.focalLengthM = undefined;
    obs.exposureTimeSec = undefined;
    obs.stackCount = s.stackCount;
    obs.fullWellElectrons = undefined;
    obs.readNoiseElectrons = undefined;
    obs.skyMagArcsec2 = undefined;
    if (s.defaultSpikeMode) {
      obs.spikeMode = s.defaultSpikeMode;
    }
    state.customBands = [s.bandIds[0], s.bandIds[1], s.bandIds[2]];
  } else if (pid === 'custom_bands') {
    obs.halphaNarrowbandWeight = 0;
    const findB = (id: string) =>
      REGISTERED_BANDS.find((b) => b.id === id) ?? REGISTERED_BANDS[4]!;
    const br = findB(state.customBands[0]);
    const bg = findB(state.customBands[1]);
    const bb = findB(state.customBands[2]);
    obs.bandIds = [br.id, bg.id, bb.id];
    obs.bandWavelengthsUm = [
      br.effectiveWavelengthUm,
      bg.effectiveWavelengthUm,
      bb.effectiveWavelengthUm,
    ];
    obs.bandLabels = [
      `${br.id} (${br.effectiveWavelengthUm.toFixed(2)} µm)`,
      `${bg.id} (${bg.effectiveWavelengthUm.toFixed(2)} µm)`,
      `${bb.id} (${bb.effectiveWavelengthUm.toFixed(2)} µm)`,
    ];
  }
}

export function applyBandPalette(state: { readonly obs: ObsState; customBands: [string, string, string] }, bands: readonly BandColour[]): string[] {
  const wrong = paletteProblems(bands);
  if (wrong.length) return wrong;
  state.customBands = leadBands(bands);
  applySurveyPreset(state, 'custom_bands');
  state.obs.bandPalette = bands.map((b) => ({ ...b }));
  return [];
}

export function observeBands(obs: ObsState, channels: readonly [ChannelChoice, ChannelChoice, ChannelChoice], whiteK?: number, tint?: [number, number, number]): void {
  for (const { um, width } of channels) channelBand(um, width);
  obs.surveyPreset = 'custom_lambda';
  delete obs.bandPalette;
  obs.bandWhiteK = whiteK; obs.bandTint = tint;
  obs.halphaNarrowbandWeight = 0;
  obs.bandIds = ['custom_r', 'custom_g', 'custom_b'];
  obs.bandWavelengthsUm = channels.map((c) => c.um) as [number, number, number];
  obs.bandWidths = channels.some((c) => c.width != null) ? channels.map((c) => c.width ?? null) as ObsState['bandWidths'] : undefined;
  obs.bandLabels = channels.map((c) => wavelengthLabel(c.um)) as [string, string, string];
}

export function applyContinuousWavelength(obs: ObsState, centerUm: number): number {
  const centre = Math.min(Math.max(centerUm, CENTRE_UM[0]), CENTRE_UM[1]);
  observeBands(obs, continuousWavelengthTriplet(centre).map((um) => ({ um })) as [ChannelChoice, ChannelChoice, ChannelChoice]);
  return centre;
}

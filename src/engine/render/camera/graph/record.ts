import type { ObsState } from '../../../../makers/cosmos/galaxy/obs';
import type { FilmId } from '../../../../makers/cosmos/galaxy/spectrum/film-device';
import { instrumentFromFilmId } from '../../film/record';
import { instrumentFromCameraPreset } from '../capture/presets';
import type { InstrumentRecord } from '../capture/records';
import { resolveCameraPresetForState } from '../optics';
import { filmOf } from './look';
import { LOOKS, lookFor, type LookId } from './looks';
import { presentationSettings, releaseFor } from './press';

export function instrumentFromLookId(id: LookId): InstrumentRecord {
  const look = LOOKS[id];
  const base = instrumentFromCameraPreset('ideal_space');
  return {
    ...base,
    id: `look:${id}`,
    name: look.name,
    family: 'look',
    tone: {
      kind: 'look',
      name: look.name,
      whiteKelvin: typeof look.white === 'number' ? look.white : 5772,
      glare: look.glare,
      black: look.black,
      margin: look.margin,
      key: look.key,
      stretch: look.stretch,
      contrast: look.contrast,
      shoulder: look.shoulder,
      detail: look.detail,
      chroma: look.chroma,
      chromaLimit: look.chromaLimit,
      whiten: look.whiten,
      oldFilm: filmOf(look),
    },
  };
}

export function instrumentFromObsState(obs: ObsState): InstrumentRecord {
  if (obs.filmDevice && obs.filmDevice !== 'telescope') {
    return instrumentFromFilmId(obs.filmDevice as FilmId, {
      exposureS: obs.filmSeconds,
      fNumber: obs.filmAperture,
      developmentMin: obs.filmDevelopmentMin,
      temperatureC: obs.filmTemperatureC,
      ageYears: obs.filmAgeYears,
      storageC: obs.filmStorageC,
      dust: obs.filmDust,
      hair: obs.filmHair,
      scratches: obs.filmScratches,
      lightLeak: obs.filmLeak,
      presentation: obs.filmPresentation,
      freezeNoise: obs.freezeDetectorNoise,
    });
  }

  const presetId = resolveCameraPresetForState(
    obs.cameraPreset,
    obs.viewSurveyMode,
    obs.surveyPreset,
    obs.spikeMode,
    obs.telescopeOptics,
  );
  const base = instrumentFromCameraPreset(presetId, obs.surveyPreset);
  const look = lookFor(obs);
  const press = releaseFor(obs);
  const pressParams = presentationSettings(obs);

  let tone = base.tone;
  if (look) {
    tone = instrumentFromLookId(obs.look!).tone;
  } else if (press && pressParams) {
    tone = {
      kind: 'press',
      name: press.name,
      balance: pressParams.balance,
      shoulder: pressParams.shoulder,
      detail: pressParams.detail,
      saturation: pressParams.saturation,
      longCompression: pressParams.longCompression,
      visWeight: pressParams.vis,
    };
  }

  return {
    ...base,
    family: press ? 'press' : look ? 'look' : base.family,
    exposure: {
      ...base.exposure,
      exposureS: obs.exposureTimeSec ?? base.exposure.exposureS,
      stackCount: obs.stackCount ?? base.exposure.stackCount,
      metering: obs.meteringMode ?? base.exposure.metering,
      iso: obs.iso ?? base.exposure.iso,
      freezeNoise: obs.freezeDetectorNoise ?? base.exposure.freezeNoise,
    },
    medium: base.medium.kind === 'digital'
      ? {
          ...base.medium,
          enableBleed: obs.enableSaturationBleed ?? base.medium.enableBleed,
          bleedStrength: obs.ccdBleed ?? base.medium.bleedStrength,
          fullWellElectrons: obs.fullWellElectrons ?? base.medium.fullWellElectrons,
          readNoiseElectrons: obs.readNoiseElectrons ?? base.medium.readNoiseElectrons,
          gainEPerAdu: obs.gainEPerAdu ?? base.medium.gainEPerAdu,
        }
      : base.medium,
    tone,
    bandWavelengthsUm: [...obs.bandWavelengthsUm],
    bandLabels: [...obs.bandLabels],
  };
}

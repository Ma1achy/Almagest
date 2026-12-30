import { linearToSrgbScalar, rec709Luma } from '../../../core/physics/light/srgb.twin';
import { succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import { FILM, GREY, filmK, filmTone } from '../camera/graph/film-curve';
import { DISPLAY_LEVELS } from '../camera/observe/tone';
import { SUBJECT_SHARE } from '../camera/meter/subject';
import type { CameraChain, Exposure, MeterRecord, NeutralFilmRecord } from './contract';
import type { Radiance } from './target';

export type { CameraChain, Exposure, MeterRecord, NeutralFilmRecord };

export const DEFAULT_METER: MeterRecord = {
  whiteQuantile: DISPLAY_LEVELS.photo.white,
  midQuantile: SUBJECT_SHARE,
  latitudeStops: FILM.latitude,
};

export const NEUTRAL_FILM: NeutralFilmRecord = {
  grey: GREY,
  contrast: FILM.contrast,
  latitude: FILM.latitude,
  toe: FILM.toe,
};

export function filmCurveWords(curve: NeutralFilmRecord = NEUTRAL_FILM) {
  const full = { white: FILM.white, contrast: curve.contrast, latitude: curve.latitude, toe: curve.toe, glare: FILM.glare };
  const knee = filmK(full);
  const whitePow = (curve.grey * 2 ** curve.latitude) ** curve.contrast;
  return { grey: curve.grey, contrast: curve.contrast, latitude: curve.latitude, toe: curve.toe, knee, whiteScale: (whitePow + knee) / whitePow };
}

export interface Screen {
  readonly rgba: Uint8Array<ArrayBuffer>;
  readonly exposure: Exposure;
}

function brightness(data: Float32Array, i: number) {
  return rec709Luma([data[i]!, data[i + 1]!, data[i + 2]!]);
}

export function meterRadiance({ radianceWm2Sr: data }: Radiance, gain: number, settings: MeterRecord = DEFAULT_METER): Exposure {
  const lit = new Float32Array(data.length / 3);
  let n = 0;
  for (let i = 0; i < data.length; i += 3) {
    const light = brightness(data, i);
    if (light > 0) lit[n++] = light;
  }
  if (!n) return { gain, meter: settings };
  lit.subarray(0, n).sort();
  const white = lit[Math.floor((n - 1) * settings.whiteQuantile)]!;
  const mid = lit[Math.floor((n - 1) * settings.midQuantile)]!;
  return { gain, meter: settings, referenceWm2Sr: Math.max(mid, white / 2 ** settings.latitudeStops) };
}

export const neutral: CameraChain<Radiance, { scene: Radiance; exposure: Exposure }, Float32Array, Radiance, Uint8Array<ArrayBuffer>> = {
  optics: succeeded,
  sensor: (scene, exposure) => succeeded({ scene, exposure }),
  film({ scene: { radianceWm2Sr: data }, exposure: { referenceWm2Sr, gain } }) {
    const image = new Float32Array(data.length);
    if (referenceWm2Sr !== undefined) for (let i = 0; i < data.length; i += 3) {
      const light = brightness(data, i);
      if (light <= 0) continue;
      const ratio = filmTone(light / referenceWm2Sr * GREY * gain) / light;
      for (let c = 0; c < 3; c++) image[i + c] = data[i + c]! * ratio;
    }
    return succeeded(image);
  },
  look(image) {
    const rgba = new Uint8Array(4 * image.length / 3);
    for (let i = 0, j = 0; i < image.length; i += 3, j += 4) {
      for (let c = 0; c < 3; c++) rgba[j + c] = Math.round(255 * linearToSrgbScalar(image[i + c]!));
      rgba[j + 3] = 255;
    }
    return succeeded(rgba);
  },
};

export function record<Optical, Signal, Developed>(
  scene: Radiance,
  camera: CameraChain<Optical, Signal, Developed, Radiance, Uint8Array<ArrayBuffer>>,
  requested: Exposure,
): Answer<Screen> {
  const exposure = requested.referenceWm2Sr === undefined ? meterRadiance(scene, requested.gain, requested.meter) : requested;
  const image = camera.optics(scene);
  if (!image.ok) return image;
  const signal = camera.sensor(image.value, exposure);
  if (!signal.ok) return signal;
  const developed = camera.film(signal.value);
  if (!developed.ok) return developed;
  const screen = camera.look(developed.value);
  return screen.ok ? succeeded({ rgba: screen.value, exposure }) : screen;
}

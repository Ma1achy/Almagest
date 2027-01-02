import { linearToSrgbScalar, rec709Luma } from '../../../core/physics/light/srgb.twin';
import { succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import { SUBJECT_SHARE } from '../camera/meter/subject';
import type { CameraChain, Exposure, MeterRecord, NeutralFilmRecord } from './contract';
import type { Radiance } from './target';

export type { CameraChain, Exposure, MeterRecord, NeutralFilmRecord };

// source: tools/light/film.py (cloud/light-everywhere)
export const GREY = .18;
interface FilmCurve {
  white: number;
  contrast: number;
  latitude: number;
  toe: number;
  glare: number;
}
export const FILM: FilmCurve = { white: 5772, contrast: 1.4, latitude: 5.5, toe: .0012, glare: .012 };

function shoulder({ grey, contrast, latitude }: Omit<NeutralFilmRecord, 'toe'>) {
  const middle = grey ** contrast, white = (grey * 2 ** latitude) ** contrast, knee = (1 - grey) * white * middle / (grey * white - middle);
  return { knee, whiteScale: (white + knee) / white };
}

export function filmK(f: FilmCurve): number {
  return shoulder({ grey: GREY, ...f }).knee;
}

export function filmTone(y: number, f: FilmCurve = FILM): number {
  const { knee, whiteScale } = shoulder({ grey: GREY, ...f });
  const q = (Math.max(y - f.toe, 0) * GREY / (GREY - f.toe) + 1e-9) ** f.contrast;
  return Math.min(1, Math.max(0, q / (q + knee) * whiteScale));
}

export type ToneFamily = 'survey' | 'press' | 'photo';

interface DisplayLevels {
  black: number;
  white: number;
  margin: number;
}

export const DISPLAY_LEVELS: Record<ToneFamily, DisplayLevels> = {
  survey: { black: .02, white: .995, margin: 2 },
  press: { black: .02, white: .995, margin: 2 },
  photo: { black: 0, white: .995, margin: 2 },
};

export const NEUTRAL_FILM: NeutralFilmRecord = { grey: GREY, contrast: FILM.contrast, latitude: FILM.latitude, toe: FILM.toe };

export const DEFAULT_METER: MeterRecord = {
  whiteQuantile: DISPLAY_LEVELS.photo.white,
  midQuantile: SUBJECT_SHARE,
  latitudeStops: NEUTRAL_FILM.latitude,
};

export function filmCurveWords(curve: NeutralFilmRecord = NEUTRAL_FILM) {
  return { grey: curve.grey, contrast: curve.contrast, latitude: curve.latitude, toe: curve.toe, ...shoulder(curve) };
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
    const { grey, contrast, toe, knee, whiteScale } = filmCurveWords(NEUTRAL_FILM);
    if (referenceWm2Sr !== undefined) for (let i = 0; i < data.length; i += 3) {
      const light = brightness(data, i);
      if (light <= 0) continue;
      const y = light / referenceWm2Sr * grey * gain;
      const shifted = Math.max(y - toe, 0) * grey / (grey - toe) + 1e-9;
      const q = shifted ** contrast;
      const ratio = Math.min(1, Math.max(0, q / (q + knee) * whiteScale)) / light;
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

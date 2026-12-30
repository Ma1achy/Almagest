import phase from '../shaders/phase.wgsl?raw';
import srgb from '../shaders/srgb.wgsl?raw';
import compose from './compose.wgsl?raw';
import expose from './expose.wgsl?raw';
import screen from './screen.wgsl?raw';
import filled from '../volume/nebulae/filled.wgsl?raw';
import front from '../volume/nebulae/front.wgsl?raw';
import ray from '../volume/nebulae/ray.wgsl?raw';
import erf from '../../../core/math/integration/erf.wgsl?raw';
import sheet from '../volume/nebulae/sheet.wgsl?raw';
import store from '../volume/nebulae/store.wgsl?raw';
import { DEFAULT_METER, NEUTRAL_FILM, filmCurveWords, type Exposure, type NeutralFilmRecord } from './camera';

export const composeCode = () => [phase, erf, store, filled, sheet, front, ray, compose].join('\n');
export const exposeCode = () => [srgb, expose].join('\n');
export const screenCode = () => screen;

// source: IEEE 754 f32 range covers 2^-100 (~7.9e-31) to 2^100 (~1.27e+30) W m^-2 sr^-1 in one unbroken histogram.
export const METER_LOG_MIN = -100;
export const METER_LOG_MAX = 100;
export const METER_BINS = 256;

export function exposeUniformWords(
  width: number,
  height: number,
  mode: 'light' | 'samples',
  exposure: Exposure,
  curve: NeutralFilmRecord = NEUTRAL_FILM,
): Uint32Array<ArrayBuffer> {
  const meter = exposure.meter ?? DEFAULT_METER;
  const film = filmCurveWords(curve);
  const words = new Uint32Array(16);
  const floats = new Float32Array(words.buffer);
  words[0] = width;
  words[1] = height;
  words[2] = mode === 'samples' ? 1 : 0;
  words[3] = METER_BINS;
  floats[4] = exposure.gain;
  floats[5] = exposure.referenceWm2Sr ?? 0;
  floats[6] = meter.whiteQuantile;
  floats[7] = meter.midQuantile;
  floats[8] = film.grey;
  floats[9] = film.contrast;
  floats[10] = meter.latitudeStops;
  floats[11] = film.toe;
  floats[12] = film.knee;
  floats[13] = film.whiteScale;
  floats[14] = METER_LOG_MIN;
  floats[15] = METER_LOG_MAX;
  return words;
}

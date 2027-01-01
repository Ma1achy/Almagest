import lattice from '../../../core/random/lattice.wgsl?raw';
import rayWork from '../../../core/math/integration/ray-work.wgsl?raw';
import phase from '../shaders/phase.wgsl?raw';
import spread from '../shaders/spread.wgsl?raw';
import srgb from '../shaders/srgb.wgsl?raw';
import apart from '../../../core/physics/frames/apart.wgsl?raw';
import bin from './bin.wgsl?raw';
import visibility from './visibility.wgsl?raw';
import compose from './compose.wgsl?raw';
import expose from './expose.wgsl?raw';
import neutralFilm from '../shaders/neutral-film.wgsl?raw';
import pixels from './radiance.wgsl?raw';
import unsound from '../shaders/unsound.wgsl?raw';
import history from './history.wgsl?raw';
import reproject from './reproject.wgsl?raw';
import earlier from './shown/earlier.wgsl?raw';
import shown from './shown/shown.wgsl?raw';
import resolve from './resolve.wgsl?raw';
import newHits from './new-hits.wgsl?raw';
import mean from './within-pixel/mean.wgsl?raw';
import apartRow from './within-pixel/apart.wgsl?raw';
import tight from '../shaders/tight.wgsl?raw';
import surfaceHit from '../shaders/surface-hit.wgsl?raw';
import lookHit from '../shaders/look-hit.wgsl?raw';
import carry from './within-pixel/carry.wgsl?raw';
import stoodWord from './within-pixel/stood.wgsl?raw';
import screen from './screen.wgsl?raw';
import falloff from '../../../core/physics/light/falloff.wgsl?raw';
import webSpectrum from '../web/spectrum.wgsl?raw';
import { nearestWebMpc, WEB_BAND_STEPS } from '../web/spectrum';
import { mpcToMetres } from '../../simulate/web/entries';
import { WEB_POINT_FLAG } from './contract';
import type { Space, VolumeShaderPart } from './contract';
import { DEFAULT_METER, NEUTRAL_FILM, filmCurveWords, type Exposure, type NeutralFilmRecord } from './camera';
import type { Channels } from './bands';
import { rec709Luma, srgbToLinearScalar } from '../../../core/physics/light/srgb.twin';
import { throughCones } from '../../../core/physics/light/filters/cones';
import { lookMatrix, SUNLIGHT } from '../camera/graph/white';
import { rayReading, type LightMode } from './mode';
import { MAX_BODY_SPACES, METER_BLOCK_PX } from './work-bounds';

const radiance = unsound + pixels;

const webCode = (primitives: string) => [
  `const WEB_POINT_FLAG: u32 = ${WEB_POINT_FLAG}u;`,
  `const WEB_BAND_STEPS: u32 = ${WEB_BAND_STEPS}u;`,
  `const WEB_NEAREST_M: f32 = ${mpcToMetres(nearestWebMpc)};`,
  falloff,
  webSpectrum.replaceAll('web_primitives', primitives),
].join('\n');

export const binCode = () => [apart, webCode('bin_prims'), bin].join('\n');
export const reprojectCode = () => [srgb, radiance, history, earlier, reproject].join('\n');
export const resolveCode = () => [srgb, radiance, history, tight, apartRow, resolve].join('\n');
export const newHitsCode = () => [resolveCode(), newHits].join('\n');
export const carryCode = () => [srgb, radiance, history, earlier, reproject, tight, apartRow, stoodWord, carry].join('\n');
export const meanCode = () => [srgb, radiance, history, tight, apartRow, surfaceHit, lookHit, stoodWord, mean].join('\n');
export const exposeCode = () => [srgb, spread, neutralFilm, radiance, expose].join('\n');
export const screenCode = () => screen;
export const shownCode = (numbers: string) => [radiance, earlier, numbers, shown].join('\n');

const partKey = ({ id, hookId }: VolumeShaderPart) => `${id}:${hookId}`;
export const partsKey = (parts: readonly VolumeShaderPart[]) => parts.map(partKey).join(',');

export function partsHeld<P extends VolumeShaderPart>(offered: readonly P[], held: readonly { readonly hookId: number }[], builtKey: string): P[] {
  const hooks = new Set(held.map(volume => volume.hookId)), built = new Set(builtKey.split(','));
  return offered.filter(part => hooks.has(part.hookId) || built.has(partKey(part)));
}

export const bodySpaces = (parts: readonly VolumeShaderPart[], held: readonly { readonly hookId: number; readonly frame: number }[]) => {
  const hooks = new Set(parts.map(part => part.hookId));
  return Math.min(MAX_BODY_SPACES, new Set(held.filter(volume => hooks.has(volume.hookId)).map(volume => volume.frame)).size);
};

export function composeCode(volumeParts: readonly VolumeShaderPart[] = [], space: Space = 'deep'): string {
  const cases = (call: (part: VolumeShaderPart) => string) =>
    volumeParts.map(part => `  if (hookId == ${part.hookId}u) { return ${call(part)}; }`).join('\n');
  return [apart, phase, lattice, rayWork, webCode('prim_data'), radiance, space === 'deep' ? visibility : '', compose]
    .join('\n')
    .replace(/\/\/ #only (deep|body)\n([\s\S]*?)\/\/ #only end\n/g, (_, where: string, own: string) => where === space ? own : '')
    .replace('// #place volume_functions', () => [...new Set(volumeParts.flatMap(part => part.modules))].filter(code => code !== lattice && code !== rayWork).join('\n'))
    .replace('  // #place volume_here', () => volumeParts.map(part => `  if (hookId == ${part.hookId}u) { return true; }`).join('\n'))
    .replace('  // #place volume_span_cases', () => cases(part => `${part.spanFn}(slot, primOff, frameRay, eyeF, opaqueM, seed)`))
    .replace('  // #place volume_begin', () => volumeParts.map(part => `  ${part.beginFn}();`).join('\n'))
    .replace('  // #place volume_reading', () => volumeParts.length ? '  return ' + volumeParts.map(part => `${part.readingFn}(reading)`).join(' + ') + ';' : '')
    .replace('  // #place volume_peak_cases', () => volumeParts.map(part => part.peakFn ? `  if (hookId == ${part.hookId}u) { return ${part.peakFn}(slot, primOff); }` : '').join('\n'))
    .replace('  // #place volume_go_cases', () => cases(part => `${part.goFn}(slot, primOff, toM, last)`));
}

// source: IEEE 754 f32 range covers 2^-100 (~7.9e-31) to 2^100 (~1.27e+30) W m^-2 sr^-1 in one unbroken histogram.
export const METER_LOG_MIN = -100;
export const METER_LOG_MAX = 100;
export const METER_BINS = 256;

export type ScreenColourMatrix = readonly (readonly number[])[];
const PLAIN_RGB: ScreenColourMatrix = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

// source: CIE 1931 colour of three cone channels, at the white of sunlight
export function screenColourMatrix({ bands, wm2PerNmgy }: Channels): ScreenColourMatrix {
  if (!throughCones(bands)) return PLAIN_RGB;
  const mean = (wm2PerNmgy[0] + wm2PerNmgy[1] + wm2PerNmgy[2]) / 3;
  return lookMatrix(SUNLIGHT).map(row => row.map((v, c) => v * mean / wm2PerNmgy[c]!));
}

// source: neutral-film.wgsl. The slope peaks where shifted^contrast = knee (contrast - 1)/(contrast + 1).
function filmSlope() {
  const { contrast, grey, toe, knee, whiteScale } = filmCurveWords();
  const q = knee * (contrast - 1) / (contrast + 1);
  return whiteScale * contrast * knee * q ** (1 - 1 / contrast) / (q + knee) ** 2 * grey / (grey - toe);
}

// source: expose.wgsl developScreen, IEC 61966-2-1. Differentiate RGB times film(Y)/Y. Both film(Y)/Y and the slope are bounded by the steepest slope. For positive bands RGB/Y lies between the column ratios.
export function oneCodeWm2Sr(referenceWm2Sr: number, gain: number, channels: Channels): number {
  if (!(referenceWm2Sr > 0 && gain > 0)) return 0;
  const matrix = screenColourMatrix(channels);
  const luma = [0, 1, 2].map(i => rec709Luma(matrix.map(row => row[i]!)));
  if (luma.some(weight => weight <= 0)) return 0;
  const sum = luma.reduce((a, b) => a + b);
  const most = Math.max(...matrix.map(row => {
    const ratio = Math.max(...row.map((v, i) => Math.abs(v) / luma[i]!));
    return row.reduce((total, value) => total + Math.abs(value), 0) + ratio * sum;
  }));
  return srgbToLinearScalar(1 / 255) * referenceWm2Sr / (NEUTRAL_FILM.grey * gain * most * filmSlope());
}

export function exposeUniformWords(
  width: number,
  height: number,
  mode: LightMode,
  exposure: Exposure,
  curve: NeutralFilmRecord = NEUTRAL_FILM,
  rowStart = 0,
  rowCount = height,
  toRgb: ScreenColourMatrix = PLAIN_RGB,
): Uint32Array<ArrayBuffer> {
  const meter = exposure.meter ?? DEFAULT_METER;
  const film = filmCurveWords(curve);
  const words = new Uint32Array(32);
  const floats = new Float32Array(words.buffer);
  toRgb.forEach((row, i) => floats.set(row, 20 + 4 * i));
  words[0] = width;
  words[1] = height;
  words[2] = rayReading(mode) ? 1 : 0;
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
  words[16] = rowStart >>> 0;
  words[17] = rowCount >>> 0;
  words[18] = METER_BLOCK_PX >>> 0;
  words[19] = 0;
  return words;
}

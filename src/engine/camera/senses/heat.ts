/**
 * Seeing by warmth: every surface by its own heat at 10 µm (Planck's law), as a thermal camera has it. The renderer's own light in that band is read back to a temperature, and that is
 * coloured by the key of the first heat pictures (cloud/other-peoples, band.py). Colour here is a label, not light.
 */
import { radiance } from '../../../core/light/planck';
import type { ObsState } from '../../../makers/galaxy/types';
import type { SenseObs, V3 } from './sense';

/** Wavelength, µm; what a thermal camera takes surfaces to give off, of a black body's light. */
export const HEAT_UM = 10, GIVES = 0.95;
/** Cold to warm, of 255. */
export const HEAT_RAMP: readonly V3[] = [[6, 5, 22], [48, 14, 84], [122, 30, 98], [196, 56, 66], [236, 116, 34], [250, 190, 66], [255, 250, 214]];
/** Where hardly anything is given off: open sky. */
export const HEAT_NONE: V3 = [3, 3, 10], LEAST = 1e-3;
/** Ends of the scale where none are asked for, C. */
export const HEAT_SCALE = [-12, 30] as const;
export const HEAT_FLOATS = 8 + 4 * HEAT_RAMP.length + 4;

/** The observation with all three channels in that band and no film; as it is, for any other sense. */
export function heatObs<T extends ObsState>(obs: T): T {
  if (obs.sense !== 'heat') return obs;
  return { ...obs, surveyPreset: 'custom_lambda', bandWavelengthsUm: [HEAT_UM, HEAT_UM, HEAT_UM], bandWidths: undefined, bandPalette: undefined, filmDevice: undefined, presentMode: 2 };
}
/** C, both ends. */
export function heatScale(obs: SenseObs): [number, number] { const low = obs.senseCold ?? HEAT_SCALE[0]; return [low, Math.max(obs.senseWarm ?? HEAT_SCALE[1], low + 1)]; }
/** Temperature, C, of a surface whose radiance is `e` of that at 300 K. Twin: `warmth` in senses-heat.wgsl. */
export const warmth = (e: number): number => { const c = 14387.77 / HEAT_UM; return c / Math.log1p(Math.expm1(c / 300) / e) - 273.15; };
export function heatColour(t: number): V3 { const x = Math.min(1, Math.max(0, t)) * (HEAT_RAMP.length - 1), i = Math.min(HEAT_RAMP.length - 2, Math.floor(x)); return HEAT_RAMP[i]!.map((v, c) => (v + (HEAT_RAMP[i + 1]![c]! - v) * (x - i)) / 255) as V3; }
/** Struct Heat of senses-heat.wgsl. */
export function heatRow(width: number, height: number, focal: number, [low, high]: readonly [number, number]): Float32Array<ArrayBuffer> {
  const c = 14387.77 / HEAT_UM;
  return new Float32Array([width, height, focal, 1 / (GIVES * radiance(300, HEAT_UM)), low, high, c, Math.expm1(c / 300), ...HEAT_RAMP.flatMap(v => [...v.map(x => x / 255), 0]), ...HEAT_NONE.map(x => x / 255), LEAST]);
}

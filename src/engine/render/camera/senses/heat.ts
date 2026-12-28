// source: cloud/other-peoples (band.py)
import { radiationUmK, radiance } from '../../../../core/physics/light/planck';
import type { ObsState } from '../../../../makers/cosmos/galaxy/obs';
import type { SenseObs } from '../../../../makers/cosmos/galaxy/obs';
import type { Vector3 } from './sense';

export const HEAT_UM = 10, GIVES = 0.95;
export const HEAT_RAMP: readonly Vector3[] = [[6, 5, 22], [48, 14, 84], [122, 30, 98], [196, 56, 66], [236, 116, 34], [250, 190, 66], [255, 250, 214]];
export const HEAT_NONE: Vector3 = [3, 3, 10], LEAST = 1e-3;
export const HEAT_SCALE = [-12, 30] as const;
export const HEAT_FLOATS = 8 + 4 * HEAT_RAMP.length + 4;

export function heatObs<T extends ObsState>(obs: T): T {
  if (obs.sense !== 'heat') return obs;
  return { ...obs, surveyPreset: 'custom_lambda', bandWavelengthsUm: [HEAT_UM, HEAT_UM, HEAT_UM], bandWidths: undefined, bandPalette: undefined, filmDevice: undefined, presentMode: 2 };
}
export function heatScale(obs: SenseObs): [lowC: number, highC: number] { const low = obs.senseCold ?? HEAT_SCALE[0];
return [low, Math.max(obs.senseWarm ?? HEAT_SCALE[1], low + 1)]; }
export function heatColour(t: number): Vector3 {
  const x = Math.min(1, Math.max(0, t)) * (HEAT_RAMP.length - 1), i = Math.min(HEAT_RAMP.length - 2, Math.floor(x));
  return HEAT_RAMP[i]!.map((v, c) => (v + (HEAT_RAMP[i + 1]![c]! - v) * (x - i)) / 255) as Vector3;
}
export function heatRow(width: number, height: number, focal: number, [low, high]: readonly [number, number]): Float32Array<ArrayBuffer> {
  const c = radiationUmK / HEAT_UM;
  return new Float32Array([
    width,
    height,
    focal,
    1 / (GIVES * radiance(300, HEAT_UM)),
    low,
    high,
    c,
    Math.expm1(c / 300),
    ...HEAT_RAMP.flatMap(v => [...v.map(x => x / 255), 0]),
    ...HEAT_NONE.map(x => x / 255),
    LEAST
  ]);
}

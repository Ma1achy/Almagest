import type { Vector3 } from '../../../../core/math/vec';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { SpectralBand } from '../../../../core/physics/light/spectrum/bands';
import { succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { AirWindowsRecord } from '../records';
import { airScaleM, airTakes } from '../adapters/air';
import type { OccluderSphere } from '../sources';
import { lightAnswer } from './answer';

export interface Channel { index: number; band: SpectralBand; weight: number; fluxNmgy: number }
export interface Lamp extends OccluderSphere { channels: Channel[] }
export interface Illumination { lamps: Lamp[]; occluders: OccluderSphere[]; aroundNmgy?: Vector3 }

export interface Daylight {
  radiusM: number;
  scaleM: number;
  angles: number;
  lamps: { disc: OccluderSphere; fluxNmgy: Vector3; air: Float32Array }[];
  occluders: OccluderSphere[];
}
export interface WithDaylight { daylight?(bands: Bands): Answer<Daylight> }

// source: interpolate in sqrt(sine of elevation) to resolve the slant path near the horizon.
// source: 32 intervals give a zenith cosine step below 1/64 at the air adapter's grazing limit of 0.05.
const INTERVALS = 32;

// source: sunlight.wgsl `shaftAt`, a table of two heights of the sun whose air takes nothing and spreads the same light from all sides
function evenly(radiusM: number, lamps: Daylight['lamps'], occluders: OccluderSphere[], around: Readonly<Vector3>): Daylight {
  const angles = 2, FAR_M = 1e30;
  return { radiusM, scaleM: FAR_M, angles, occluders, lamps: lamps.map((lamp, i) => {
    const air = new Float32Array(angles * 8 + 4);
    for (let at = 0; at < angles; at++) for (let c = 0; c < 3; c++) {
      air[8 * at + c] = 1;
      if (!i) air[8 * at + 4 + c] = around[c]! / lamp.fluxNmgy[c]!;
    }
    return { ...lamp, air };
  }) };
}

export function daylightAt(radiusM: number, column: AirWindowsRecord | undefined, sky: Illumination): Answer<Daylight> {
  const angles = column ? INTERVALS + 1 : 0;
  const lamps: Daylight['lamps'] = [];
  for (const { channels, ...disc } of sky.lamps) {
    const fluxNmgy: Vector3 = [0, 0, 0];
    for (const channel of channels) fluxNmgy[channel.index]! += channel.fluxNmgy;
    const air = new Float32Array(angles ? angles * 8 + 4 : 0);
    for (const { fluxNmgy: flux, band, index, weight } of channels) {
      if (!column) continue;
      const share = fluxNmgy[index]! > 0 ? flux / fluxNmgy[index]! : weight;
      for (let i = 0; i < angles; i++) {
        const zenithCosine = (i / INTERVALS) ** 2;
        const answer = lightAnswer(airTakes({ ...column, zenithCosine }, band));
        if (!answer.ok) return answer;
        const { letThrough, spread, reflected, asymmetryG } = answer.value;
        air[8 * i + index]! += share * letThrough;
        air[8 * i + 4 + index]! += share * spread;
        if (i === INTERVALS) air[8 * angles + index]! += share * (spread + reflected);
        if (asymmetryG !== undefined) air[8 * i + 3] = asymmetryG;
      }
    }
    lamps.push({ disc, fluxNmgy, air });
  }
  if (sky.aroundNmgy && !column) return succeeded(evenly(radiusM, lamps, sky.occluders, sky.aroundNmgy));
  return succeeded({ radiusM, scaleM: column ? airScaleM(column) : 0, angles, lamps, occluders: sky.occluders });
}

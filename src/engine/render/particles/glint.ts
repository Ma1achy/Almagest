import type { Vector3 } from '../../../core/math/vec';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { WATER_VAPOUR } from '../../../core/physics/matter/vapour';
import { succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import { bandRadiance } from '../light/planck-table';
import type { CloudColumn } from '../volume/clouds/gives';
import { illuminate } from '../volume/clouds/illumination';

export interface Glint { readonly temperatureK: number; readonly radiusShare: number }

const COLDEST_K = 1000, HOTTEST_K = 40_000, HALVINGS = 24;

export function colourTemperatureK(light: Vector3, bands: Bands): number {
  const wanted = light[2] / light[0];
  let low = COLDEST_K, high = HOTTEST_K;
  for (let i = 0; i < HALVINGS; i++) {
    const middle = Math.sqrt(low * high);
    if (bandRadiance(bands, 2, middle) / bandRadiance(bands, 0, middle) < wanted) low = middle;
    else high = middle;
  }
  return Math.sqrt(low * high);
}

export function glintOf(column: CloudColumn, heightM: number, ray: Vector3, radiusM: number, bands: Bands): Answer<Glint | undefined> {
  const medium = { ...column.sample(heightM, heightM), radiusUm: radiusM * 1e6 };
  if (!medium.refractiveIndex) medium.refractiveIndex = WATER_VAPOUR.refractiveIndex;
  const lit = illuminate(column, medium, heightM, ray, bands);
  if (!lit.ok) return lit;
  const { sourceNmgySr } = lit.value;
  if (!(Math.min(...sourceNmgySr) > 0)) return succeeded(undefined);
  const temperatureK = colourTemperatureK(sourceNmgySr, bands);
  // source: a drop of cross-section pi r^2 sends S pi r^2 per steradian; a ball of radiance B sends B pi R^2, so R = r sqrt(S / B)
  return succeeded({ temperatureK, radiusShare: Math.sqrt(sourceNmgySr[1] / bandRadiance(bands, 1, temperatureK)) });
}

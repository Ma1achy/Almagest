import type { SurfaceQuery } from '../../../../makers/built/settlements/siting/terrain';
import type { Metres, UnitDir3 } from '../../../../makers/built/settlements/units';
import { localToSphereDir } from '../../../../makers/built/settlements/world';
import type { GroundNow } from '../../../run/fields/near';

const DAYS = 365, FULL_GROWTH = 3000;

export function growthShare(kelvin: number, rainMYr: number): number {
  // source: Lieth (1975), Miami model: growth of plants a year, g/m2, by warmth (C) and by rain (mm)
  const byWarmth = FULL_GROWTH / (1 + Math.exp(1.315 - 0.119 * (kelvin - 273.15))), byRain = FULL_GROWTH * (1 - Math.exp(-0.664 * rainMYr));
  return Math.min(byWarmth, byRain) / FULL_GROWTH;
}

export function surfaceOfWorld(ground: GroundNow & Required<Pick<GroundNow, 'climate' | 'water'>>, centre: UnitDir3, radiusM: Metres): SurfaceQuery {
  const at = (eastM: Metres, northM: Metres): [number, number, number] => [...localToSphereDir(centre, eastM, northM, radiusM)];
  const height = (e: Metres, n: Metres) => ground.relief(at(e, n)), climate = (e: Metres, n: Metres) => ground.climate(at(e, n));
  const rainMYr = (e: Metres, n: Metres) => climate(e, n).rainMm * DAYS / 1000;
  return {
    elevationM: height,
    waterDepthM: (e, n) => Math.max(0, -height(e, n)),
    hasFreshWater: (e, n) => { const d = at(e, n); return ground.relief(d) >= 0 && ground.water(d) !== null; },
    soilFertility: (e, n) => growthShare(climate(e, n).kelvin, rainMYr(e, n)) * (1 - ground.broken(at(e, n))),
    temperatureK: (e, n) => climate(e, n).kelvin,
    rainMYr,
  };
}

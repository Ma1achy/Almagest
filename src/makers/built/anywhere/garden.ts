import { clamp } from '../../../core/math/vec';
import { solvents } from '../../../core/physics/matter/solvents';
import { DAY } from '../../../universe/systems/record';
import { succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import type { LandscapeService } from '../enclosures/gives';

export interface Garden {
  readonly temperatureK: number;
  readonly passiveK: number;
  readonly floorM2: number;
  readonly bedsM2: number;
  readonly lampsW: number;
  readonly daylightW: number;
  readonly heatWm2: number;
  readonly flooded: boolean;
  readonly sealedShare: number;
  readonly waterDepthM: number;
  readonly thermalMassJPerM2K: number;
}

// source: Celsius definition, SI Brochure.
export const celsius = (kelvin: number) => kelvin - solvents.water.melt;

// source: closed garden design. No rainfall, irrigated beds, still air, dry breathing mix 21% oxygen.
// source: light relative to the annual mean equatorial flux used by PlaceConditions, 417 W/m².
// source: thermal and drainage stores, measured heat capacity per m², 1 W/(m² K) loss and a one-day irrigation reservoir.
export function gardenService(garden: Garden): Answer<LandscapeService> {
  const { temperatureK, passiveK, floorM2, bedsM2, lampsW, daylightW, heatWm2, flooded, sealedShare } = garden;
  const meanWarmthC = celsius(temperatureK);
  const conductanceWm2K = 1;
  const warmthTimeS = garden.thermalMassJPerM2K / conductanceWm2K;
  const soilShare = clamp(bedsM2 / floorM2, 0, 1);
  const monthlyRainMm = Array<number>(12).fill(0);
  const daylight = daylightW / (417 * floorM2);
  return succeeded({
    held: {
      elevationM: 0, depthM: garden.waterDepthM, slope: 0, aspectSun: 0, monthlyWarmthC: Array<number>(12).fill(meanWarmthC),
      meanWarmthC, coldestMonthC: meanWarmthC, warmestMonthC: meanWarmthC, monthlyRainMm, rainMmYr: 0,
      wetness: soilShare, lightShare: daylight + lampsW / (417 * floorM2), soilShare, saltPpt: 0, dimsPerM: [0, 0],
      oxygenShare: flooded ? 0 : 0.21 * sealedShare, heatWm2, windMS: 0,
    },
    passive: { lightShare: daylight, monthlyRainMm, rainMmYr: 0, warmthC: celsius(passiveK),
      warmthTimeS, wetness: flooded ? 1 : 0, drainageTimeS: DAY },
  });
}

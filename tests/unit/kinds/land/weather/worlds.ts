import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';
import { buildWorldClimate, type ClimateRecord } from '../../../../../src/makers/land/terrain-processes/climate';
import { climateOverDryGround } from '../../../../../src/kinds/land/planet/living/air/weather-climate';
import { AMMONIA_VAPOUR, METHANE_VAPOUR, WATER_VAPOUR, type ClimateMean, type WeatherWorld } from '../../../../../src/makers/land/weather';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { giantRecordOf } from '../../../../../src/kinds/land/planet/giants/profile';
import { CLIMATES } from '../../../makers/land/terrain-processes/climate/worlds';

const under = (r: ClimateRecord) => ({ radiusM: r.radiusM, gravityMS2: r.gravityMS2, sky: r.sky, lapseKM: r.lapseKM, surfacePressurePa: r.pressurePa, heatCapacityJKgK: r.heatCapacityJKgK });
const DAY = 86400, still = { landRoughnessM: 0.02, vapour: WATER_VAPOUR };
// source: NASA planetary fact sheets
export const EARTH: WeatherWorld = { ...under(CLIMATES.terra), ...still, seed: 7, meanTemperatureK: 288, molarMassKg: 0.02897, waterShare: 0.71, dustSupply: 0.12 };
export const MARS: WeatherWorld = { ...under(CLIMATES.thinAir), ...still, seed: 11, meanTemperatureK: 215, molarMassKg: 0.04334, waterShare: 0, dustSupply: 1 };
export const TITAN: WeatherWorld = { ...EARTH, seed: 13, radiusM: 2.575e6, gravityMS2: 1.352, surfacePressurePa: 146700, meanTemperatureK: 94, molarMassKg: 0.0286, heatCapacityJKgK: 1044, vapour: METHANE_VAPOUR };
export const JUPITER: WeatherWorld = { ...EARTH, seed: 5, radiusM: 7e7, gravityMS2: 24.79, sky: { ...EARTH.sky, yearS: 4332.6 * DAY, spinS: 35730, tiltRad: 0.0546 }, surfacePressurePa: 1e5,
  meanTemperatureK: 165, molarMassKg: 0.00222, heatCapacityJKgK: 12360, waterShare: 0, dustSupply: 0, giant: giantRecordOf({ ...WORLDS.giant, like: 'jupiter' }), vapour: AMMONIA_VAPOUR };

const lands = (d: Vector3) => 900 * Math.sin(3 * d[0] + 1) * Math.cos(2.5 * d[1] - d[2]) - 500;
const over = (r: ClimateRecord, heightM: (d: Vector3) => number) => climateOverDryGround(buildWorldClimate(r, heightM), heightM);
export const earthClimate: ClimateMean = over(CLIMATES.terra, lands);
export const marsClimate: ClimateMean = over(CLIMATES.thinAir, () => 0);
export const noGround: ClimateMean = { sampleAt: () => { throw Error('no ground'); } };

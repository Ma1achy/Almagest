import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { levelForCellM } from '../../../../../core/math/geometry/cube';
import { sampleClimateAt, type ClimateSky, type WorldClimate } from '../../../../../makers/land/climate';
import { airProperties } from '../../../../../universe/systems/air/climate/record';
import { add, cross, scale, smooth, unit } from '../../../../../makers/land/terrain/noise';
import { AMMONIA_VAPOUR, METHANE_VAPOUR, SILICATE_VAPOUR, WATER_VAPOUR, type ClimateMean, type VapourRecord, type WeatherWorld } from '../../../../../makers/land/weather';
import type { Moment } from '../../../../../universe/time/clock';
import { broadGroundM, mountainsAt } from '../ground/broad';
import { CLIMATE_SIDE, eastOf, finerClimate, lapse, readAt, type Globe } from '../../../../../makers/land/planet-sites/living/globe';
import { molar, type Planet } from '../../../../../makers/land/planet-sites/living/record';
import { giantRecordOf } from '../../giants/profile';

const ONE_BAR_PA = 1e5;

function vapourOf(planet: Planet): VapourRecord {
  if (planet.giant && planet.warmth > 700) return SILICATE_VAPOUR;
  if (planet.warmth < 130 && (planet.gases.ch4 ?? 0) > 0.005) return METHANE_VAPOUR;
  return planet.giant ? AMMONIA_VAPOUR : WATER_VAPOUR;
}
// source: Franz et al. 2017 and Trainer et al. 2019 for the air of Mars, 210 parts of water in a million by number; it stands for every world without a sea whose record names no water: 1e-4 by weight, which freezes high over a cold world and never over a hot one
const TRACE_OF_WATER_KG_KG = 1e-4;

export function weatherWorldFromPlanet(planet: Planet, radiusM: number, sky: ClimateSky): WeatherWorld {
  const dusty = planet.hazeKind === 'dust' || planet.hazeKind === 'red';
  const dustSupply = dusty ? Math.min(1, Math.max(0.35, planet.haze)) : Math.max(0.05, 0.25 * (1 - planet.water));
  return {
    seed: planet.seed,
    radiusM,
    gravityMS2: planet.gravity,
    sky,
    lapseKM: lapse(planet),
    surfacePressurePa: planet.giant ? ONE_BAR_PA : planet.pressure,
    meanTemperatureK: planet.warmth,
    molarMassKg: molar(planet.gases),
    heatCapacityJKgK: airProperties(planet.gases).heatCapacityJKgK,
    waterShare: planet.giant ? 0 : planet.water,
    dustSupply: planet.giant ? 0 : dustSupply,
    landRoughnessM: planet.water > 0.9 ? 0.005 : 0.03,
    ...planet.giant && { giant: giantRecordOf(planet) },
    vapour: vapourOf(planet),
    ...!planet.giant && planet.water === 0 && vapourOf(planet) === WATER_VAPOUR && { mostVapourKgKg: TRACE_OF_WATER_KG_KG },
    co2Share: planet.gases.co2,
  };
}

interface Ground {
  heightM(dir: Vector3): number;
  ridgeHeightM(dir: Vector3, elevationM: number, riseM: number): number;
  inland(dir: Vector3): number;
}
const SLOPE_REACH_M = 18000;

function climateMean(climate: WorldClimate, ground: Ground, globe?: Globe): ClimateMean {
  const stepRad = SLOPE_REACH_M / climate.record.radiusM;
  return {
    sampleAt(dir: Vector3, moment: Moment) {
      const elevationM = ground.heightM(dir), now = sampleClimateAt(climate, dir, elevationM, moment, globe && finerClimate(globe, dir));
      const east = eastOf(dir), north = cross(dir, east), blows = now.windSpeedMS > 0.2;
      const from = blows ? unit(add(dir, add(scale(east, -stepRad * now.windEastMS / now.windSpeedMS), scale(north, -stepRad * now.windNorthMS / now.windSpeedMS)))) : dir;
      const upwindM = blows ? ground.heightM(from) : elevationM;
      const riseM = climate.record.hasWater ? Math.max(0, elevationM) - Math.max(0, upwindM) : elevationM - upwindM;
      const upwindSlope = Math.max(-0.6, Math.min(0.9, riseM / 700));
      return {
        seaLevelTemperatureK: now.seaLevelKelvin,
        dayWaveK: now.kelvin - now.monthKelvin,
        elevationM,
        seaShare: now.isSea ? 1 : 0,
        precipitationMYr: now.rainMYr,
        relativeHumidity: Math.max(0.02, Math.min(0.98, now.humidity)),
        meanWindEastMS: now.windEastMS,
        meanWindNorthMS: now.windNorthMS,
        inlandShare: ground.inland(dir),
        upwindSlope,
        ridgeHeightM: ground.ridgeHeightM(dir, elevationM, riseM),
        ridgeHalfWidthM: 12000,
        leeDistanceM: upwindSlope < 0 ? 15000 : -8000,
        meanHeapsCover: now.heaps,
        meanDecksCover: now.decks,
        meanHighCover: now.high,
      };
    },
  };
}

export function climateFromGlobe(planet: Planet, globe: Globe): ClimateMean {
  const level = levelForCellM(globe.seasonal.record.radiusM, SLOPE_REACH_M);
  return climateMean(globe.seasonal, {
    heightM: dir => broadGroundM(planet, globe, dir, level),
    ridgeHeightM: (dir, elevationM) => elevationM > 0 ? mountainsAt(planet, globe, dir) * 2200 * (9.81 / globe.seasonal.record.gravityMS2) : 0,
    inland: dir => smooth(0, 1, readAt(globe.inland, CLIMATE_SIDE, dir)),
  }, globe);
}

export const climateOverDryGround = (climate: WorldClimate, heightM: (dir: Vector3) => number): ClimateMean =>
  climateMean(climate, {
    heightM,
    ridgeHeightM: (_, _elevationM, riseM) => Math.abs(riseM),
    inland: () => 1,
  });

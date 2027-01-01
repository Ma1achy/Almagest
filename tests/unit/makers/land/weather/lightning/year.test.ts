import { expect, it } from 'vitest';
import type { Vector3 } from '../../../../../../src/core/physics/light/sunlight';
import { climateFromGlobe, weatherWorldFromPlanet } from '../../../../../../src/kinds/land/planet/living/air/weather-climate';
import { globe } from '../../../../../../src/makers/land/planet-sites/living/globe';
import { WORLDS } from '../../../../../../src/makers/land/planet-sites/living/record';
import { openWeather } from '../../../../../../src/session/world-fields/weather/face';
import { steps } from '../../../../../../src/universe/time/clock';
import { valueOf } from '../../../../names/value';
import { EARTH } from '../../../../kinds/land/weather/worlds';

const RADIUS_M = 6.371e6, PLACES = 240, DATES = 24, HOURS = 8766;
// source: Christian et al. 2003, J. Geophys. Res. 108(D1) 4005, abstract: 1.4e9 flashes a year, 2.7 on a square kilometre, ten on land for one at sea;
// with 0.29 of land that is 7.5 on land and 0.75 at sea. ESTIMATE, the room: a factor of four, since 0.91 of the 1.11 m of rain that the climate gives the land here falls from storms
const LAND_A_YEAR = 7.5, SEA_A_YEAR = 0.75, ROOM = 4;

it('gives an Earth its lightning in a year, over land and over sea', () => {
  const made = globe(WORLDS.wet, RADIUS_M), climate = climateFromGlobe(WORLDS.wet, made), world = weatherWorldFromPlanet(WORLDS.wet, RADIUS_M, EARTH.sky);
  const land = { sum: 0, count: 0 }, sea = { sum: 0, count: 0 };
  for (let k = 0; k < DATES; k++) {
    const moment = steps((k + 0.37) / DATES * 365.25 * 86400 + k * 7 % 24 * 3600), weather = valueOf(openWeather(world, climate, { address: 'sky', moment }));
    for (let i = 0; i < PLACES; i++) {
      const z = 1 - (2 * i + 1) / PLACES, r = Math.sqrt(1 - z * z), a = i * Math.PI * (3 - Math.sqrt(5)) + k, direction: Vector3 = [r * Math.cos(a), r * Math.sin(a), z];
      const side = climate.sampleAt(direction, moment).inlandShare > 0.5 ? land : sea;
      side.sum += valueOf(weather.at({ direction, cellM: 50000 })).sky.storm.flashRatePerKm2H;
      side.count++;
    }
  }
  const landYear = land.sum / land.count * HOURS, seaYear = sea.sum / sea.count * HOURS;
  console.log(`flashes on a square kilometre a year: land ${landYear.toFixed(2)}, sea ${seaYear.toFixed(2)}`);
  for (const [found, real] of [[landYear, LAND_A_YEAR], [seaYear, SEA_A_YEAR]] as const) {
    expect(found).toBeGreaterThan(real / ROOM);
    expect(found).toBeLessThan(real * ROOM);
  }
}, 300_000);

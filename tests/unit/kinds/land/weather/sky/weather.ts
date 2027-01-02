import { steps } from '../../../../../../src/universe/time/clock';
import { succeeded } from '../../../../../../src/core/result';
import { climateFromGlobe, weatherWorldFromPlanet } from '../../../../../../src/kinds/land/planet/living/air/weather-climate';
import { columnFields } from '../../../../../../src/kinds/land/weather/sky/fields';
import type { Core } from '../../../../../../src/kinds/land/weather/core';
import { weatherGlobe } from '../../../../../../src/kinds/land/weather/sky/globe';
import { openGlobe } from '../../../../../../src/kinds/land/weather/sky/maker';
import { atOnce } from '../../../../../../src/makers/cosmos/galaxy/slices';
import { globe } from '../../../../../../src/makers/land/planet-sites/living/globe';
import { livingPlanet } from '../../../../../../src/makers/land/planet-sites/living/of-body';
import type { Waters } from '../../../../../../src/makers/land/waters/gives';
import { openWeather } from '../../../../../../src/session/world-fields/weather/face';
import type { Spot } from '../../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../../src/universe/address/place-key';
import { solarSystemRecord } from '../../../../../../src/universe/systems/laid/solar';
import { loadWasm } from '../../../../helpers/wasm';
import { valueOf } from '../../../../names/value';

export type Sample = (x: number, y: number, z: number, halfKm: number, size: number, start: number, end: number) => number;
const wasm = new URL('../../../../../../src/kinds/land/weather/weather.wasm', import.meta.url);

export function skyAt(id: string, hours = 48) {
  const system = solarSystemRecord(), body = system.bodies.find(b => b.id === id)!;
  const planet = livingPlanet(system, body), ground = globe(planet, body.radius);
  const climate = climateFromGlobe(planet, ground);
  const world = weatherWorldFromPlanet(planet, body.radius, planet.sky!);
  const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: id });
  const moment = steps((hours - 48) * 3600);
  const weather = valueOf(openWeather(world, climate, { address, moment }));
  const waters = { at({ direction }: Spot) {
    const { seaShare, elevationM } = climate.sampleAt(direction, moment);
    return succeeded({ surfacePresent: seaShare > 0, bedHeightM: elevationM });
  } } as unknown as Waters;
  const air = valueOf(atOnce(weatherGlobe(weather, waters, undefined, 'sketch')));
  const core = loadWasm<Core & { inputs: Sample; columns: Sample }>(wasm);
  const sky = { globe: air, hours, gravityMS2: planet.gravity, spinRadS: 2 * Math.PI / planet.day };
  openGlobe(core, sky, 64);
  const fields = valueOf(columnFields(core, air, hours, 64));
  return { core, fields, sky, radiusKm: air.radiusM / 1000, hours, seed: planet.seed };
}

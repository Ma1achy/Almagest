import { expect, it } from 'vitest';
import { weatherWorldFromPlanet } from '../../../../../../src/kinds/land/planet/living/air/weather-climate';
import { WORLDS, type Planet } from '../../../../../../src/makers/land/planet-sites/living/record';
import { WATER_VAPOUR } from '../../../../../../src/makers/land/weather/records';
import { CLIMATES } from '../../climate/worlds';

const desert: Planet = { ...WORLDS.wet, water: 0, gases: { co2: 0.95 } }, air = (planet: Planet) => weatherWorldFromPlanet(planet, 6e6, CLIMATES.terra.sky);

// source: Venus and Mars: a world was given ammonia or water by its warmth alone, and a humidity aloft that nothing had supplied
it('gives a dry world no gas that is not in its air, and no more water than a trace', () => {
  expect(air({ ...desert, warmth: 210, pressure: 636 }).vapour).toBe(WATER_VAPOUR);
  expect(air(desert).mostVapourKgKg).toBe(1e-4);
  expect(air({ ...desert, water: 0.5 }).mostVapourKgKg).toBeUndefined();
});

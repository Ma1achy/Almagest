import { expect, it } from 'vitest';
import { HOLM, isles } from '../../../../../src/makers/land/local-ground/isles';
import { livingPlanet } from '../../../../../src/makers/land/planet-sites/living/of-body';
import { landOf, wet } from '../../../../../src/makers/land/planet-sites/living/record';
import { makeSystem } from '../../../../../src/universe/systems/make';
import plug from '../../../../../src/kinds/land/planet/plug';

it('uses the lift setting and the gravity of a wet generated planet without enabling life', () => {
  const system = makeSystem({ seed: 24, mass: 1, age: 4.5, metals: 0 });
  const planet = livingPlanet(system, system.bodies.find(b => b.id === 'A3')!);
  expect(wet(planet)).toBe(true);
  expect(landOf(planet)?.floats).toBeUndefined();
  const land = landOf(planet, HOLM.field)!;
  expect(land.floats).toBe(HOLM.field);
  expect(land.planet?.imagined).toBeUndefined();
  expect(landOf({ ...planet, water: 0 }, HOLM.field)?.floats).toBeUndefined();
  expect(landOf({ ...planet, gravity: 1000 }, HOLM.field)?.floats).toBeUndefined();
  expect(plug.causes.imaginedLand.usual).toBe(0);
  const recipe = { ...HOLM, seed: land.seed, field: land.floats!, g: land.gravity };
  const islands = isles(recipe, -6000, -6000, 6000, 6000);
  expect(islands.length).toBeGreaterThan(0);
  expect(isles(recipe, -6000, -6000, 6000, 6000)).toEqual(islands);
});

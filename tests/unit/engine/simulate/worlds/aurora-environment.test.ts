import { expect, it } from 'vitest';
import { fieldOf, ovalOf, windAt } from '../../../../../src/kinds/cosmos/aurora/magnetism';
import { solveBodyEnvironment } from '../../../../../src/makers/cosmos/magnetism/face';
import { magnetOf } from '../../../../../src/makers/land/planet-sites/living/of-body';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { DAY, luminosity, stars, AU } from '../../../../../src/universe/systems/record';

it('uses the same dynamo, wind and auroral oval for a slow rotator and a tidal moon', () => {
  const made = Array.from({ length: 16 }, (_, i) => makeSystem({ seed: i + 1, mass: 1, age: 4.6, metals: 0, stars: 1 }))
    .find(system => system.bodies.some(body => body.kind === 'planet' && body.make === 'rock')
      && system.bodies.some(body => body.kind === 'moon'));
  expect(made).toBeDefined();
  if (!made) return;
  const planet = made.bodies.find(body => body.kind === 'planet' && body.make === 'rock');
  const moon = made.bodies.find(body => body.kind === 'moon');
  expect(planet).toBeDefined();
  expect(moon).toBeDefined();
  if (!planet || !moon) return;
  const worlds = [{ ...planet, day: 243 * DAY }, { ...moon, tide: 2 }];
  const system = { ...made, bodies: made.bodies.map(body => worlds.find(world => world.id === body.id) ?? body) };
  const watts = stars(system).reduce((sum, star) => sum + luminosity(star), 0);
  for (const world of worlds) {
    const environment = solveBodyEnvironment(system, world.id);
    expect(environment.ok && environment.value.kind).toBe('world');
    if (!environment.ok || environment.value.kind !== 'world') continue;
    const { field, wind, oval } = environment.value;
    const magnet = magnetOf(system, world, watts, (planet.orbit?.a ?? AU) / AU);
    expect(fieldOf(magnet)?.surfaceT ?? 0).toBe(field.surfaceEquatorialDipoleT);
    expect(windAt(magnet).densityCm3).toBe(wind.protonDensityCm3);
    const globe = ovalOf(magnet, [1, 0, 0]);
    if (oval.kind === 'global-oval') {
      expect(globe?.own.colat).toBe(oval.centerColatitudeDeg);
      expect(globe?.own.flux).toBe(oval.energyFluxMwM2);
    } else expect(globe).toBeNull();
  }
});

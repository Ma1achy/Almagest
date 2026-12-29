import { expect, it } from 'vitest';
import { gasAt, giantRecordOf } from '../../../../../../src/kinds/land/planet/giants/profile';
import { kindOf } from '../../../../../../src/kinds/land/planet/giants/look';
import { livingPlanet } from '../../../../../../src/makers/land/planet-sites/living/of-body';
import { WORLDS } from '../../../../../../src/makers/land/planet-sites/living/record';
import { makeSystem } from '../../../../../../src/universe/systems/make';

it('gives a seeded giant its own bands, jets and vortices', () => {
  const system = makeSystem({ seed: 713, age: 4.6, mass: 1, metals: 0, stars: 2 });
  const body = system.bodies.find(body => body.kind === 'planet');
  expect(body).toBeDefined();
  if (!body) return;
  const planet = livingPlanet(system, { ...body, make: 'giant', warmth: 145, day: 42_000, radius: 70_000_000, mix: undefined });
  const quicker = { ...planet, day: planet.day / 4 };
  const warmer = { ...planet, warmth: 165 };
  expect(kindOf(quicker)).toBe(kindOf(planet));
  expect(kindOf(warmer)).toBe(kindOf(planet));
  const first = giantRecordOf(planet);
  expect(giantRecordOf({ ...planet })).toEqual(first);
  expect(giantRecordOf(quicker).jetLats.length).toBeGreaterThan(first.jetLats.length);
  expect(giantRecordOf(warmer).jetWinds).not.toEqual(first.jetWinds);
  expect(giantRecordOf({ ...planet, internalFluxWm2: 5 }).jetWinds).not.toEqual(first.jetWinds);
  expect(giantRecordOf({ ...planet, seed: planet.seed + 2 }).vortices).not.toEqual(first.vortices);
  expect(gasAt(planet, [1, 0, 0])).toMatchObject({ windEastMS: expect.any(Number), bands: expect.any(Number) });
});

it('preserves the jets of an explicitly named design', () => {
  const saturn = WORLDS.giant;
  expect(giantRecordOf({ ...saturn, seed: saturn.seed + 1, day: saturn.day / 2 })).toEqual(giantRecordOf(saturn));
});

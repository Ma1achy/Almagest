import { expect, it } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { weatherWorldFromPlanet } from '../../../../../src/kinds/land/planet/living/air/weather-climate';
import { livingPlanet } from '../../../../../src/makers/land/planet-sites/living/of-body';
import { specificGasConstant } from '../../../../../src/makers/land/weather/records';
import { facesFor } from '../../../../../src/session/plug/faces';
import type { Plug } from '../../../../../src/session/plug/contract';
import plug from '../../../../../src/session/world-fields/weather/plug';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { gravity } from '../../../../../src/universe/systems/record';
import { NONE } from '../../../../../src/universe/common';
import { placeKey } from '../../../../../src/universe/address/place-key';

it('reads a giant atmosphere from the planet face without requiring a ground climate', async () => {
  const { system, body } = Array.from({ length: 20 }, (_, index) => makeSystem({
    seed: index + 1, mass: 1, age: 4.6, metals: 0, stars: 1, crowd: 8,
  })).flatMap(system => system.bodies.filter(body => body.make === 'giant' || body.make === 'neptune').map(body => ({ system, body })))[0]!;
  const planet: Plug = {
    id: 'seeded-giant', name: 'Seeded giant', ticket: 'test',
    gives: { planet: { open: async () => ({ of: async () => succeeded({
      system, body, gravityMS2: gravity(body), meanK: body.warmth, airPa: body.air, airShares: {},
    }) }) } },
  };
  const observer: Plug = { id: 'observer', name: 'Observer', ticket: 'test', reads: ['weather'] };
  const take = facesFor([planet, plug], { seed: 7, how: NONE })(observer);
  const weather = await take('weather');
  expect(weather.ok).toBe(true);
  if (!weather.ok) return;
  const air = await weather.value.of({ address: placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: body.id }), moment: 0n });
  expect(air.ok).toBe(true);
  if (!air.ok) return;
  const sample = air.value.at({ direction: [1, 0, 0], heightM: 75_000, cellM: 1000 });
  expect(sample).toMatchObject({ ok: true, value: { temperatureK: expect.any(Number), altitudeM: 75_000, densityKgM3: expect.any(Number) } });
  if (!sample.ok) return;
  const model = livingPlanet(system, body);
  const world = weatherWorldFromPlanet(model, body.radius, model.sky!);
  const { pressurePa, temperatureK, mixingRatioKgKg } = sample.value;
  const dryKgM3 = pressurePa / ((specificGasConstant(world) + mixingRatioKgKg * world.vapour.gasConstantJKgK) * temperatureK);
  expect(sample.value).toMatchObject({ densityKgM3: expect.closeTo(dryKgM3 + mixingRatioKgKg * dryKgM3, 10) });
});

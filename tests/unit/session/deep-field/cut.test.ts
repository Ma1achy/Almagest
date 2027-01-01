import { expect, it } from 'vitest';
import plug from '../../../../src/session/deep-field/plug';
import type { VerbAsk } from '../../../../src/session/plug/contract';
import { failed } from '../../../../src/core/result';
import { NONE } from '../../../../src/universe/common';
import { surfaceHeat } from '../../../../src/makers/cosmos/interiors/heat';
import { EARTH_KG } from '../../../../src/universe/systems/record';
import { makeSystem } from '../../../../src/universe/systems/make';

it('cuts three worlds of one seeded system and explains their fields and plates', async () => {
  const system = makeSystem({ seed: 104, mass: 1, age: 4.6, metals: 0, stars: 1 });
  const ids = ['A3', 'A1', 'A5'];
  const planets = ids.flatMap(id => system.bodies.filter(body => body.id === id && body.kind === 'planet'));
  expect(planets).toHaveLength(3);
  const ask: Omit<VerbAsk, 'args'> = {
    seed: 104, how: NONE, system, moment: 0n, flags: { geometry: 'true' }, address: null,
    take: async face => failed({ kind: 'not-in-yet', face, asker: 'test' }),
  };
  const args = ['cut', ...ids];
  const card = plug.verbs[0]!;
  const answer = await card.answer({ ...ask, args });
  expect(answer).toMatchObject({
    ok: true,
    value: { moment: '0', worlds: planets.map(planet => ({
      id: planet.id, radiusM: planet.radius,
      core: expect.any(Array), field: { regime: expect.any(String) }, heat: { tectonicRegime: expect.any(String) },
      drawing: { cut: { triangles: expect.any(Number) } },
      geometry: { triangles: expect.any(Array), lines: expect.any(Array) },
    })) },
  });
  if (answer.ok) {
    const { worlds } = answer.value as { worlds: { field: { regime: string }; heat: { tectonicRegime: string; surfaceFluxWm2: number }; plates: unknown }[] };
    expect(new Set(worlds.map(world => world.heat.surfaceFluxWm2)).size).toBe(3);
    expect(worlds.map(world => world.heat.tectonicRegime)).toEqual(['mobile-lid', 'stagnant-lid', 'none']);
    expect(worlds.map(world => world.field.regime)).toEqual(['dipolar-dynamo', 'dipolar-dynamo', 'multipolar-dynamo']);
    expect(worlds[0]?.plates).toMatchObject({ count: 10, boundaries: expect.any(Number) });
    expect(worlds[1]?.plates).toMatchObject({ count: 1, boundaries: 0 });
    expect(worlds[2]?.plates).toMatchObject({ kind: 'nothing-there', what: 'solid crust' });
  }
  const repeated = await card.answer({ ...ask, args: ['cut', planets[0]!.id, planets[0]!.id, planets[1]!.id] });
  expect(repeated).toMatchObject({ ok: false, error: { kind: 'usage' } });
});

it('moves no plates where the water of a world is frozen', () => {
  // source: IAPWS R14-08(2011), ice Ih melts at 269 K only above some 47 MPa; Rose 2015, at a mean of 272 to 282 K the sea freezes only beyond 40 to 50 degrees of latitude
  const heat = (surfaceWarmthK: number, surfacePressurePa: number) => surfaceHeat({ id: 'A1', seed: 1, spinPeriodS: 86400, insolationWm2: 1361, gasShare: 0, massKg: EARTH_KG, ironShare: 0.32, waterShare: 1e-3, ageGyr: 4.5, surfaceWarmthK, surfacePressurePa }).tectonicRegime;
  expect(heat(288, 1e5)).toBe('mobile-lid');
  expect(heat(269.4, 1e5)).toBe('mobile-lid');
  expect(heat(250, 1e5)).toBe('stagnant-lid');
  expect(heat(269.4, 6e7)).toBe('mobile-lid');
});

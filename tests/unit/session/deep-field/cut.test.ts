import { expect, it } from 'vitest';
import plug from '../../../../src/session/deep-field/plug';
import type { VerbAsk } from '../../../../src/session/plug/contract';
import { failed } from '../../../../src/core/result';
import { NONE } from '../../../../src/universe/common';
import { makeSystem } from '../../../../src/universe/systems/make';

it('cuts three worlds of one seeded system and explains their fields and plates', async () => {
  const system = makeSystem({ seed: 11, mass: 1, age: 4.6, metals: 0, stars: 1 });
  const ids = ['A2', 'A1', 'A4'];
  const planets = ids.flatMap(id => system.bodies.filter(body => body.id === id && body.kind === 'planet'));
  expect(planets).toHaveLength(3);
  const ask: Omit<VerbAsk, 'args'> = {
    seed: 11, how: NONE, system, moment: 0n, flags: { geometry: 'true' }, address: null,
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
    expect(worlds[0]?.plates).toMatchObject({ count: 11, boundaries: expect.any(Number) });
    expect(worlds[1]?.plates).toMatchObject({ count: 1, boundaries: 0 });
    expect(worlds[2]?.plates).toMatchObject({ kind: 'nothing-there', what: 'solid crust' });
  }
  const repeated = await card.answer({ ...ask, args: ['cut', planets[0]!.id, planets[0]!.id, planets[1]!.id] });
  expect(repeated).toMatchObject({ ok: false, error: { kind: 'usage' } });
});

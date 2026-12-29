import { expect, it } from 'vitest';
import { lifeAsked } from '../../../../../src/session/life-web/ask';
import { beltsAsked } from '../../../../../src/session/small-bodies/ask';
import { climateAsked, mineralsAsked, weatherAsked } from '../../../../../src/search/place-asked';
import { livingPlanet } from '../../../../../src/makers/land/planet-sites/living/of-body';
import { wet } from '../../../../../src/makers/land/planet-sites/living/record';
import { NONE } from '../../../../../src/universe/common';
import { makeSystem } from '../../../../../src/universe/systems/make';
import type { VerbAsk } from '../../../../../src/session/plug/contract';
import { value } from './kit';

const systems = Array.from({ length: 40 }, (_, i) => makeSystem({ seed: i + 1, mass: i % 3 ? 0.9 : 0.35, age: 4.5, metals: 0 }));
const system = systems.find(s => s.bodies.some(b => b.make === 'sea' && wet(livingPlanet(s, b)) && (livingPlanet(s, b).gases.o2 ?? 0) > 0.1))!;
const ask = (...args: string[]): VerbAsk => ({ args, flags: {}, seed: 1, how: NONE, moment: 0n, address: null, system, bodies: system.bodies, take: async () => ({ ok: false, error: { kind: 'not-in-yet', face: 'climate' } }) as never });

it('one place answers for climate, weather, minerals and life with one warmth and one ground', async () => {
  for (const at of [['10', '20'], ['-35', '100'], ['50', '-60']]) {
    const climate = value(await climateAsked(ask(...at), 0n)), weather = value(await weatherAsked(ask(...at), 0n)), minerals = value(await mineralsAsked(ask(...at), 0n));
    expect(climate.kelvin).toBeGreaterThan(150);
    expect(weather.body).toBe(climate.body);
    expect(Object.values(minerals.elements).reduce((a, x) => a + x, 0)).toBeCloseTo(1, 6);
    const web = value(lifeAsked(ask('web', ...at))) as { body: string; kinds: { id: string }[] };
    expect(web.body).toBe(climate.body);
    const fuels = value(lifeAsked(ask('fuels', ...at))) as { fuels: { ok: boolean } };
    expect(fuels.fuels.ok).toBe(true);
    if (web.kinds[0]) for (const word of ['why', 'gone']) expect(lifeAsked(ask(word, web.kinds[0].id, ...at)).ok, word).toBe(true);
  }
});

it('says what it lacks', async () => {
  expect(lifeAsked({ ...ask('web', '1', '2'), system: undefined })).toEqual({ ok: false, error: { kind: 'usage', say: 'Visit a star first with go star' } });
  expect(await climateAsked(ask('91', '0'), 0n)).toEqual({ ok: false, error: { kind: 'usage', say: 'Give latitude and longitude in degrees' } });
  expect((await climateAsked({ ...ask('1', '0'), flags: { kind: 'Z9' } }, 0n)).ok).toBe(false);
  expect(beltsAsked(ask()).ok).toBe(true);
  expect(beltsAsked(ask('nothing')).ok).toBe(false);
});

import { expect, it } from 'vitest';
import { climateAsked } from '../../../../../src/session/world-fields/climate/asked';
import { lifeAtAddress } from '../../../../../src/session/life-web/at';
import { beltsAsked } from '../../../../../src/session/small-bodies/ask';
import type { VerbAsk } from '../../../../../src/session/plug/contract';
import { NONE } from '../../../../../src/universe/common';
import { makeSystem } from '../../../../../src/universe/systems/make';

const system = makeSystem({ seed: 1, mass: 0.35, age: 4.5, metals: 0 });
const ask = (...args: string[]): VerbAsk => ({ args, flags: {}, seed: 1, how: NONE, moment: 0n, address: '10/273/448/247/0>8/12/3/0/17', system, bodies: system.bodies,
  take: async () => ({ ok: false, error: { kind: 'not-in-yet', face: 'climate' } }) as never });

it('says what it lacks', async () => {
  expect(await climateAsked({ ...ask('1', '2'), system: undefined })).toEqual({ ok: false, error: { kind: 'usage', say: 'Visit a star first with go star' } });
  expect(await climateAsked(ask('91', '0'))).toEqual({ ok: false, error: { kind: 'usage', say: 'Give latitude and longitude in degrees' } });
  expect((await climateAsked({ ...ask('1', '0'), flags: { kind: 'Z9' } })).ok).toBe(false);
  expect(await climateAsked(ask('1', '0'))).toMatchObject({ ok: false, error: { kind: 'not-in-yet' } });
  // source: 67e1a7426, at the star itself the nearest world is asked; only a given address must name its world
  expect(await lifeAtAddress(ask('web', '1', '2'))).toMatchObject({ ok: false, error: { kind: 'not-in-yet' } });
  const web = ask('web', '1', '2');
  expect(await lifeAtAddress({ ...web, flags: { address: web.address! } })).toMatchObject({ ok: false, error: { kind: 'usage' } });
  expect(beltsAsked(ask()).ok).toBe(true);
  expect(beltsAsked(ask('nothing')).ok).toBe(false);
});

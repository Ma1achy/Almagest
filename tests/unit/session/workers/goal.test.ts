import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../src/core/result';
import { worldDestination } from '../../../../src/app/destination';
import { goalAhead } from '../../../../src/session/workers/goal';
import { WORLDS } from '../../../../src/makers/land/planet-sites/living/record';
import { HOME_SYSTEM_KEY } from '../../../../src/universe/address/home';
import { NONE } from '../../../../src/universe/common';
import { valueOf } from '../../names/value';

const universe = { seed: 1, how: NONE }, shelf = { left: null, of: () => undefined };

it('names the first place only where nobody asked for another', () => {
  expect(valueOf(worldDestination(new URLSearchParams(), shelf)).goal).toBe(HOME_SYSTEM_KEY + '>Earth');
  expect(valueOf(worldDestination(new URLSearchParams('seed=1'), shelf)).goal).toBeUndefined();
});

function hands(land: object) {
  const asked: [string, string, unknown][] = [];
  const request = vi.fn(async (_plan: unknown, job: string, data: { address?: string }, reason: string) => {
    asked.push([job, reason, data.address]);
    return job === 'land' ? { result: land } : job === 'charter' ? { shore: 0 } : { air: {} };
  });
  return { asked, jobs: { request } as never };
}

it('makes the land, the charter and the climate of the goal one after another, behind all that a picture waits for', async () => {
  const { asked, jobs } = hands(succeeded({ recipe: { land: { planet: WORLDS.wet }, radiusM: 6e6 } }));
  expect(await goalAhead(jobs, universe, HOME_SYSTEM_KEY + '>Earth', 0n)).toEqual(succeeded('made'));
  expect(asked).toEqual([['land', 'chosen', HOME_SYSTEM_KEY + '>Earth'], ['charter', 'chosen', undefined], ['climate', 'chosen', undefined]]);
});

it('asks for no charter where the goal has no living ground, or its land is refused', async () => {
  const dry = hands(succeeded({ recipe: { land: {}, radiusM: 1e6 } })), none = hands(failed({ kind: 'part-not-in-yet', what: 'land' }));
  expect(await goalAhead(dry.jobs, universe, HOME_SYSTEM_KEY + '>Moon', 0n)).toEqual(succeeded('no living ground'));
  expect(await goalAhead(none.jobs, universe, HOME_SYSTEM_KEY + '>Earth', 0n)).toEqual(failed({ kind: 'part-not-in-yet', what: 'land' }));
  expect([...dry.asked, ...none.asked].map(([job]) => job)).toEqual(['land', 'land']);
});

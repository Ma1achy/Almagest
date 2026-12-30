import { expect, it } from 'vitest';
import { failed } from '../../../../src/core/result';
import { Jobs } from '../../../../src/engine/run/jobs/queue';
import { addressOf } from '../../../../src/session/galaxy/scene';
import { crewAges } from '../../../../src/session/workers/ages';
import type { AgesAsk } from '../../../../src/session/workers/catalogue-plan';
import { NONE } from '../../../../src/universe/common';

it('groups the distinct dates of one galaxy and returns each refusal to the right reader', async () => {
  const calls: AgesAsk[] = [];
  const jobs = new Jobs({ size: 2, stop() {}, async run(_, _job, data) {
    const ask = data as AgesAsk;
    calls.push(ask);
    return ask.ticks.map(why => failed({ kind: 'address-not-found', address: ask.address, why }));
  } });
  const age = crewAges(jobs, () => 72);
  const address = addressOf('10/273/448/247/0');
  const read = (seed: number, moment: bigint) => age({ seed, how: NONE, address, moment });
  const a = read(1, 30n), b = read(1, 12n), c = read(2, 12n), d = read(2, 7n), repeat = read(1, 30n);
  const answers = await Promise.all([a, b, c, d, repeat]);
  expect(calls.map(({ seed, ticks }) => [seed, ticks])).toEqual([[1, ['30', '12']], [2, ['12', '7']]]);
  expect(answers.map(answer => answer.ok ? undefined : answer.error)).toEqual(
    ['30', '12', '12', '7', '30'].map(why => ({ kind: 'address-not-found', address, why })));
  jobs.stop();
});

it('reports a cancelled batch to every reader with its address', async () => {
  const jobs = new Jobs({ size: 1, stop() {}, run: () => new Promise<never>(() => {}) });
  const age = crewAges(jobs, () => 72), address = addressOf('10/273/448/247/0');
  const pending = [1n, 2n].map(moment => age({ seed: 1, how: NONE, address, moment }));
  jobs.stop();
  for (const answer of await Promise.all(pending)) {
    expect(answer).toMatchObject({ ok: false, error: { kind: 'address-not-found', address, why: expect.stringContaining('Could not read the galaxy ages') } });
  }
});

import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../src/core/result';
import type { Plug, TakeFor } from '../../../../src/session/plug/contract';
import { pluggedJobs } from '../../../../src/session/plug/jobs';
import { NONE } from '../../../../src/universe/common';

const asked = (moment: bigint, seed = 1) => ({ universe: { seed, how: NONE }, address: 'a', moment });
type Asked = ReturnType<typeof asked>;

function hand(answer: () => ReturnType<typeof succeeded<object>> | ReturnType<typeof failed<{ kind: 'part-not-in-yet'; what: string }>>) {
  const of = vi.fn(async () => answer());
  const giver = { id: 'giver', name: 'Giver', ticket: '', gives: { weather: { open: async () => ({ of }) } } };
  const asker = (id: string) => ({ id, name: id, ticket: '', reads: ['weather'], jobs: async (takeFor: TakeFor) => [{ id, jobs: { ask: { estimateMs: 1,
    async run({ universe, ...place }: Asked) { const face = await takeFor(universe)('weather'); return face.ok ? face.value.of(place) : face; } } } }] });
  const open = pluggedJobs([giver, asker('ground'), asker('air')] as unknown as readonly Plug[]);
  let id = 0;
  return { of, async ask(source: string, data: Asked) {
    const run = await open(source)!;
    return run.ok ? run.value({ id: id++, source, job: 'ask', data }) : run;
  } };
}

it('opens what a hand reads of a dated world once for the jobs of every kind', async () => {
  const { of, ask } = hand(() => succeeded({}));
  await ask('ground', asked(0n));
  await ask('ground', asked(0n));
  await ask('air', asked(0n));
  expect(of).toHaveBeenCalledTimes(1);
  await ask('air', asked(1n));
  expect(of).toHaveBeenCalledTimes(2);
  await ask('air', asked(0n, 2));
  expect(of).toHaveBeenCalledTimes(3);
});

it('asks again for what was refused', async () => {
  const { of, ask } = hand(() => failed({ kind: 'part-not-in-yet', what: 'rain' }));
  await ask('ground', asked(0n));
  await ask('air', asked(0n));
  expect(of).toHaveBeenCalledTimes(2);
});

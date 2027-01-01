import { expect, it, vi } from 'vitest';
import { Jobs, type Plan } from '../../../../../src/engine/run/jobs/queue';

const universe = { seed: 1, how: {} } as never;
const plan = { id: 'surface', jobs: {
  page: { estimateMs: 5, world: ({ address }: { address: string }) => ({ universe, address, ticks: '0' }) },
  plain: { estimateMs: 5 },
} } satisfies Plan;

it('gives a page to a hand only when its world was told, and asks nothing once it is', async () => {
  const run = vi.fn(async () => ({ made: true })), jobs = new Jobs({ size: 1, stop() {}, run });
  let tell!: () => void, isTold = false;
  const world = new Promise<void>(done => { tell = () => { isTold = true; done(); }; });
  const asked = jobs.tellWorld = vi.fn(() => isTold ? undefined : world);
  const first = jobs.request(plan, 'page', { address: 'a' }, 'screen');
  await jobs.request(plan, 'plain', { address: 'a' }, 'screen');
  expect(run.mock.calls).toHaveLength(1);
  tell();
  expect(await first).toEqual({ made: true });
  await jobs.request(plan, 'page', { address: 'b' }, 'screen');
  expect(run.mock.calls).toHaveLength(3);
  expect(asked).toHaveBeenCalledTimes(3);
});

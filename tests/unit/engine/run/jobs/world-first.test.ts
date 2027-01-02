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
  expect(asked).toHaveBeenCalledTimes(2);
});

function beforeItsWorld(shelf?: ConstructorParameters<typeof Jobs>[2]) {
  const run = vi.fn(async (_: string, _job: string, data: unknown) => ({ made: data })), jobs = new Jobs({ size: 1, stop() {}, run }, undefined, shelf);
  let tell!: () => void, fail!: (why: Error) => void;
  const told = new Promise<void>((yes, no) => { tell = yes; fail = no; });
  jobs.tellWorld = () => told;
  return { jobs, run, tell, fail, ask: (address: string, px: number, signal?: AbortSignal) => jobs.request<{ made: unknown }>(plan, 'page', { address }, 'screen', signal, () => px) };
}

it('has the wish in the queue, by its rank and with its reason, before the world of it is told', async () => {
  const { jobs, run, tell, ask } = beforeItsWorld(), stop = new AbortController();
  const near = ask('near', 2), wide = ask('wide', 200), left = ask('left', 400, stop.signal).catch((why: unknown) => why);
  expect([...jobs.wishes()].map(({ state, askedPx }) => [state, askedPx])).toEqual([['waiting for its world', 2], ['waiting for its world', 200], ['waiting for its world', 400]]);
  stop.abort();
  await left;
  expect(jobs.active).toBe(2);
  tell();
  await Promise.all([near, wide]);
  expect(run.mock.calls.map(call => call[2])).toEqual([{ address: 'wide' }, { address: 'near' }]);
});

it('takes the answer from the shelf without waiting for the world, and goes on when the world cannot be told', async () => {
  const kept = { made: 'kept' }, { jobs, run, ask, fail } = beforeItsWorld({ take: async (name: string) => name.includes('old') ? kept : undefined, give() {} } as never);
  expect(await jobs.request({ id: 'surface', jobs: { page: { ...plan.jobs.page, estimateMs: 50, keep: 'page-1' } } }, 'page', { address: 'old' }, 'screen')).toBe(kept);
  const other = ask('new', 1);
  expect(run).not.toHaveBeenCalled();
  fail(new Error('no such world'));
  expect(await other).toEqual({ made: { address: 'new' } });
});

it('makes what the telling of a world needs by what the wishes lack that wait for that world', async () => {
  const run = vi.fn(async (_: string, _job: string, data: unknown) => ({ made: data })), jobs = new Jobs({ size: 1, stop() {}, run });
  const plain = (what: string, errand: Parameters<Jobs['request']>[3], px?: () => number) => jobs.request(plan, 'plain', { what }, errand, undefined, px);
  const busy = plain('busy', 'screen', () => 1);
  jobs.tellWorld = ({ address }) => address.startsWith('star>moon') ? plain('crust', { reason: 'screen', of: 'star>moon' }) : undefined;
  const air = jobs.request(plan, 'page', { address: 'star>moon>ground' }, 'screen', undefined, () => 1053), pages = ['a', 'b', 'c'].map(what => plain(what, 'screen', () => .01));
  const other = plain('crust of another world', { reason: 'screen', of: 'star>mars' });
  await Promise.all([busy, air, other, ...pages]);
  const order = run.mock.calls.map(call => { const { what, address } = call[2] as { what?: string; address?: string }; return what ?? address; });
  expect(order.slice(0, 2)).toEqual(['busy', 'crust']);
  expect(order.at(-1)).toBe('crust of another world');
});

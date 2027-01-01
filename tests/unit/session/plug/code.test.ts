import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../src/core/result';
import type { Plug } from '../../../../src/session/plug/contract';
import { codeAhead, codeJobs } from '../../../../src/session/plug/code';

const plug = (id: string, first?: string) => ({ id, name: id, ticket: '', jobs: { first, open: vi.fn() } }) as unknown as Plug;
const list = [plug('land', 'crust'), plug('ring'), plug('page', 'charter')];

it('asks every hand once to load the code, behind all that a picture wants', () => {
  const request = vi.fn(async () => ({}));
  codeAhead({ hands: 3, request } as never, list);
  const calls = request.mock.calls as unknown as [{ jobs: { load: { sector(ask: object): number } } }, string, object, string][];
  expect(calls.map(([plan, , ask]) => Math.floor(plan.jobs.load.sector(ask) * 3))).toEqual([0, 1, 2]);
  expect(new Set(calls.map(([, , , reason]) => reason))).toEqual(new Set(['preview']));
});

it('loads the systems that name a first piece of work, and says which one could not be loaded', async () => {
  const open = vi.fn(async (_id: string, _job?: string) => succeeded(vi.fn()));
  expect(await codeJobs(open as never, list).jobs.load.run()).toEqual({ systems: ['land', 'page'] });
  expect(open.mock.calls).toEqual([['land', 'crust'], ['page', 'charter']]);
  const lost = async () => failed({ kind: 'not-loaded', system: 'Land', why: 'gone' } as const);
  await expect(codeJobs(lost as never, list).jobs.load.run()).rejects.toThrow('land did not load: gone');
});

it('asks one hand, after the code, for what a system needs in every world', () => {
  const request = vi.fn(async () => ({})), clouds = { ...plug('clouds'), jobs: { open: vi.fn(), resting: { job: 'block', estimateMs: 640, sector: 0.99 } } } as unknown as Plug;
  codeAhead({ hands: 4, request } as never, [...list, clouds]);
  const calls = request.mock.calls as unknown as [{ id: string; jobs: Record<string, { sector(): number }> }, string, object, string][];
  expect(calls).toHaveLength(5);
  const [plan, job, , reason] = calls[4]!;
  expect([plan.id, job, reason, Math.floor(plan.jobs.block!.sector() * 4)]).toEqual(['clouds', 'block', 'preview', 3]);
});

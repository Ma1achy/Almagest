import { afterEach, expect, it, vi } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import type { CrewCall, CrewReply } from '../../../../src/engine/run/jobs/crew';
import { planetPlan } from '../../../../src/kinds/land/planet/requests';
import { WORLDS } from '../../../../src/makers/land/planet-sites/living/record';
import { barePage, read } from '../../../../tools/checks/rules.mjs';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.resetModules(); });

it('keeps a search worker from reaching the crew worker through shared jobs', () => {
  const files = read('.');
  const roots = ['src/search/find/match.worker.ts'];
  const crew = 'src/session/workers/crew.worker.ts';
  const jobs = 'src/engine/run/jobs/index.ts';
  expect(barePage(files, roots).files).not.toContain(crew);
  files.set(jobs, files.get(jobs) + "\nnew Worker(new URL('../../../session/workers/crew.worker.ts', import.meta.url), { type: 'module' });");
  expect(barePage(files, roots).files).toContain(crew);
});

async function hand() {
  const said: unknown[] = [], scope = { onmessage: undefined as ((event: { data: unknown }) => Promise<void>) | undefined, postMessage: (data: unknown) => { said.push(data); } };
  vi.stubGlobal('self', scope);
  await import('../../../../src/session/workers/crew.worker');
  return async (job: string, data: unknown) => {
    await scope.onmessage!({ data: { id: 1, source: planetPlan.id, job, data } satisfies CrewCall });
    return said.at(-1) as CrewReply;
  };
}

it('makes in the page\'s own workers the globe of a world', async () => {
  const answer = await (await hand())('globe', { planet: WORLDS.wet, radiusM: 6.2e6 });
  expect('made' in answer && Object.keys(answer.made)).toEqual(['globe']);
});

it.each(['charter', 'page', 'patch', 'deep', 'held', 'globe', 'crust', 'plate-history', 'dry-climate'])('knows in the page\'s own workers the job %s that the ground of a world needs', async job => {
  const reply = await (await hand())(job, null);
  if ('error' in reply) expect(reply.error).not.toMatch(/No job/);
});

it('applies earlier worker news before starting a dependent job', async () => {
  let finish!: () => void;
  const received = new Promise<void>(done => { finish = done; });
  let ready = false;
  const plugs = await import('../../../../src/session/plug/jobs');
  vi.spyOn(plugs, 'pluggedNews').mockReturnValue(async () => { await received; ready = true; });
  vi.spyOn(plugs, 'pluggedJobs').mockReturnValue(async () => succeeded(async () => ({
    reply: { id: 1, made: { ready } }, move: [],
  })));
  const postMessage = vi.fn(), scope = { onmessage: undefined as ((event: { data: unknown }) => Promise<void>) | undefined, postMessage };
  vi.stubGlobal('self', scope);
  await import('../../../../src/session/workers/crew.worker');
  const news = scope.onmessage!({ data: { topic: 'map', value: {} } });
  const work = scope.onmessage!({ data: { id: 1, source: 'test', job: 'sample', data: null } satisfies CrewCall });
  await new Promise(done => setImmediate(done));
  const beforeNews = postMessage.mock.calls.length;
  finish();
  await Promise.all([news, work]);
  expect(beforeNews).toBe(1);
  const reply = postMessage.mock.calls.at(-1)?.[0];
  expect(reply).toEqual({ id: 1, made: { ready: true }, receivedMs: expect.any(Number), madeAtMs: expect.any(Number) });
  expect(reply.madeAtMs).toBeGreaterThanOrEqual(reply.receivedMs);
});

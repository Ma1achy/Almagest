import { afterEach, expect, it, vi } from 'vitest';
import type { CrewCall, CrewReply } from '../../../../src/engine/run/jobs/crew';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.resetModules(); });

it('forgets the name of a piece whose system did not load, so that no later piece is told beside it', async () => {
  const { plugs } = await import('../../../../src/session/plug/cards'), all = plugs as unknown as object[];
  const broken = { id: 'lost', name: 'Lost', jobs: { open: async () => { throw new Error('gone'); } } };
  const whole = { id: 'whole', name: 'Whole', jobs: { open: async () => [{ id: 'whole', jobs: { piece: { estimateMs: 1, run: () => ({}) } } }] } };
  all.unshift(broken, whole);
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ name: 'https://page/a.js', startTime: 0, responseEnd: 50, decodedBodySize: 9 } as unknown as PerformanceEntry]);
  const said: CrewReply[] = [], scope = { onmessage: undefined as ((event: { data: unknown }) => Promise<void>) | undefined, postMessage: (data: CrewReply) => { said.push(data); } };
  vi.stubGlobal('self', scope);
  await import('../../../../src/session/workers/crew.worker');
  const ask = async (id: number, source: string) => { await scope.onmessage!({ data: { id, source, job: 'piece', data: null } satisfies CrewCall }); return said.at(-1)!; };
  const lost = await ask(1, 'lost');
  expect('error' in lost && lost.error).toMatch(/gone/);
  const made = await ask(2, 'whole');
  expect('dear' in made && made.dear?.map(({ key }) => key)).toEqual(['']);
  all.splice(0, 2);
});

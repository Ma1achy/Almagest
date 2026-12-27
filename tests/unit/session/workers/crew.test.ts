import { afterEach, expect, it, vi } from 'vitest';
import type { CrewCall, CrewReply } from '../../../../src/engine/crew';
import { planetPlan } from '../../../../src/kinds/planet/requests';
import { WORLDS } from '../../../../src/kinds/planet/living/record';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

it('knows in the page\'s own workers what the ground of a world with weather needs', async () => {
  const said: unknown[] = [], scope = { onmessage: undefined as ((event: { data: unknown }) => Promise<void>) | undefined, postMessage: (data: unknown) => { said.push(data); } };
  vi.stubGlobal('self', scope);
  await import('../../../../src/session/workers/crew.worker');
  const ask = async (job: string, data: unknown) => {
    await scope.onmessage!({ data: { id: 1, source: planetPlan.id, job, data } satisfies CrewCall });
    return said.at(-1) as CrewReply;
  };
  const answer = await ask('globe', { planet: WORLDS.wet, radiusM: 6.2e6 });
  expect('made' in answer && Object.keys(answer.made)).toEqual(['globe', 'weather']);
  // What the page's ground, flights and fields ask of a planet; clouds, seas and rivers belong to the photograph.
  for (const job of ['page', 'patch', 'deep', 'held', 'globe', 'weather']) {
    const reply = await ask(job, null);
    if ('error' in reply) expect(reply.error).not.toMatch(/No job/);
  }
}, 120000);

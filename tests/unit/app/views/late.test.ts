import { expect, it, vi } from 'vitest';
import { settled } from '../../../../src/ui/agent/settled';
import { visit } from '../../session/visit';

it('names what is late when the crew never ends', async () => {
  vi.stubGlobal('__ALMAGEST_VERSION__', '0');
  const previousScope = globalThis.self;
  const { session, turn } = await visit(undefined, 320, 200, 'never ends');
  const until = performance.now() + 30_000;
  while (!session.flat?.answer && performance.now() < until) await turn();
  expect(session.flat?.answer).toBeDefined();
  expect(globalThis.self).toBe(previousScope);
  const pending = () => ['crew.worker.ts #2: web tiles / fill (job 7)'];
  const done = await settled(session, { turn, pending }, 4000);
  expect(done.ok).toBe(false);
  if (!done.ok) {
    expect(done.error.late.filter(label => !pending().includes(label)).join(' ')).toMatch(/web|galaxies/);
    expect(done.error.late).toContain(pending()[0]);
  }
  session.gpu.close();
  vi.unstubAllGlobals();
});

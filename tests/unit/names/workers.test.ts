import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

/** The worker's own side, with the messages it posts. `broken`: the first post fails. */
async function open(load: () => Promise<unknown>, broken = false) {
  const posted: unknown[] = [], scope = globalThis as unknown as { onmessage: (e: { data: unknown }) => void };
  vi.resetModules(); vi.stubGlobal('WorkerGlobalScope', class {}); vi.stubGlobal('onmessage', null);
  vi.stubGlobal('postMessage', (m: unknown) => { if (broken) { broken = false; throw new Error('Not sent'); } posted.push(m); });
  await load(); return { posted, ask: (data: unknown) => scope.onmessage({ data }) };
}
it.each([
  ['pictures', () => import('../../../src/names/picture/worker'), { id: 4, do: 'mark', picture: null, record: null }],
  ['search', () => import('../../../src/search/worker'), { id: 4, do: 'about', where: null }],
] as const)('%s: a failure that the answer itself cannot tell is still told', async (_, load, question) => {
  const a = await open(load); a.ask(null); await vi.waitFor(() => expect(a.posted).toHaveLength(1)); expect(a.posted[0]).toMatchObject({ id: 0, error: expect.any(String) as string });
  const b = await open(load, true); b.ask(question); await vi.waitFor(() => expect(b.posted).toHaveLength(1)); expect(b.posted[0]).toMatchObject({ id: 4, error: 'Not sent' });
});

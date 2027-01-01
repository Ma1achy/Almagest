import { afterAll, expect, it, vi } from 'vitest';
import { frameWorker } from './worker';

afterAll(() => { vi.unstubAllGlobals(); });

it('keeps what is asked while its makers still load, and is not broken by it', async () => {
  const worker = await frameWorker({ at: null, seed: 1 });
  worker.postMessage({ aside: 5, ask: { of: 'late' } });
  const first = await worker.next((m): m is { aside: number; told: unknown } | { refused: string } => 'aside' in m || 'refused' in m);
  expect(first).toEqual({ aside: 5, told: null });
});

import { workStore } from '../../../src/app/storage/work';
import { afterEach, expect, it, vi } from 'vitest';
import { workerFaults } from '../../../src/core/workers/spawn';
import { browserShelf, Shelf } from '../../../src/engine/run/memory/shelf';
import { keepWork, workShelf } from '../../../src/engine/run/jobs';

afterEach(() => { keepWork(undefined); vi.unstubAllGlobals(); });

it('shares the supplied shelf without asking the browser from the engine', () => {
  const shelf = new Shelf({
    get: vi.fn(), put: vi.fn(), touch: vi.fn(), drop: vi.fn(), notes: vi.fn(),
  });
  keepWork(shelf);
  expect(browserShelf()).toBe(shelf);
  expect(workShelf()).toBe(shelf);
  keepWork(undefined);
  expect(browserShelf()).toBeUndefined();
});

it('distinguishes absent storage from access denied by the browser', () => {
  const cause = new DOMException('private', 'SecurityError');
  const refused = workStore({ get indexedDB(): IDBFactory { throw cause; } });
  expect(refused).toEqual({ ok: false, error: { kind: 'denied', cause } });
  expect(workStore({} as typeof globalThis)).toEqual({ ok: true, value: undefined });
});

it('reports a blocked database once and closes a late connection', async () => {
  const close = vi.fn(), request = { result: { close } } as unknown as IDBOpenDBRequest;
  const open = vi.fn(() => request);
  const store = workStore({ indexedDB: { open } as unknown as IDBFactory });
  expect(store.ok).toBe(true);
  if (!store.ok) return;
  const reading = store.value!.take('a');
  expect(open).toHaveBeenCalledWith('almagest-made', 1);
  request.onblocked!(new Event('blocked') as IDBVersionChangeEvent);
  await expect(reading).resolves.toBeUndefined();
  expect(workerFaults.some(text => text.includes('held by another page'))).toBe(true);
  request.onsuccess!(new Event('success'));
  expect(close).toHaveBeenCalledOnce();
  await store.value!.take('b');
  expect(open).toHaveBeenCalledOnce();
});

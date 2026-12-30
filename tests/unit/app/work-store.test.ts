import { linkedStore } from '../../../src/app/storage/work-link';
import { workStore } from '../../../src/app/storage/work';
import { afterEach, expect, it, vi } from 'vitest';
import { workerFaults } from '../../../src/core/workers/spawn';
import { browserShelf, roomBytes, saysOfShelf, MOST_BYTES, type PageShelf } from '../../../src/engine/run/memory/shelf';
import { connectWork, keepWork, stopWork, supplyWorkers, work, workShelf } from '../../../src/engine/run/jobs';

afterEach(() => { keepWork(undefined); stopWork(); vi.unstubAllGlobals(); });

it('shares the supplied shelf without asking the browser from the engine', () => {
  const shelf: PageShelf = { through: vi.fn(), take: vi.fn(), give: vi.fn(), share: vi.fn() };
  keepWork(shelf);
  expect(browserShelf()).toBe(shelf);
  expect(workShelf()).toBe(shelf);
  keepWork(undefined);
  expect(browserShelf()).toBeUndefined();
});

it('names absent storage and access denied by the browser', async () => {
  const cause = new DOMException('private', 'SecurityError');
  expect(await workStore({ get indexedDB(): IDBFactory { throw cause; } })).toEqual({ ok: false, error: { kind: 'denied', cause } });
  expect(await workStore({} as typeof globalThis)).toEqual({ ok: false, error: { kind: 'absent' } });
  expect(saysOfShelf({ kind: 'absent' })).toContain('made again');
});

it('names a private window that opens a store and then refuses it', async () => {
  const request = { error: new DOMException('A mutation operation was attempted', 'InvalidStateError') } as unknown as IDBOpenDBRequest;
  const opening = workStore({ indexedDB: { open: () => request } as unknown as IDBFactory });
  request.onerror!(new Event('error'));
  expect(await opening).toMatchObject({ ok: false, error: { kind: 'denied' } });
});

it('names a database that another page holds, and closes a late connection', async () => {
  const close = vi.fn(), request = { result: { close } } as unknown as IDBOpenDBRequest;
  const open = vi.fn(() => request);
  const opening = workStore({ indexedDB: { open } as unknown as IDBFactory });
  expect(open).toHaveBeenCalledWith('almagest-made', 1);
  request.onblocked!(new Event('blocked') as IDBVersionChangeEvent);
  expect(await opening).toMatchObject({ ok: false, error: { kind: 'blocked' } });
  request.onsuccess!(new Event('success'));
  expect(close).toHaveBeenCalledOnce();
});

it('takes a quarter of what the browser still gives, and a fixed room without a figure', () => {
  expect(roomBytes(undefined)).toBe(MOST_BYTES);
  expect(roomBytes(400e6)).toBe(100e6);
  expect(roomBytes(1e12)).toBe(2 ** 30);
  expect(roomBytes(0)).toBe(0);
});

it('makes the work again when the store worker is lost, for readers that wait and for readers to come', async () => {
  const port = { postMessage: vi.fn(), onerror: undefined as ((e: unknown) => void) | undefined };
  const store = linkedStore('build', () => port as unknown as Worker);
  expect(port.postMessage).toHaveBeenCalledOnce();
  const waiting = store.through('a', () => Promise.resolve({ made: 1 }));
  port.onerror!({ message: 'stopped' });
  expect(await waiting).toEqual({ made: 1 });
  expect(await store.through('b', () => Promise.resolve({ made: 2 }))).toEqual({ made: 2 });
  expect(workerFaults.join()).toContain('Saved work cannot be read');
  const lost = vi.fn();
  store.share({} as MessagePort, lost);
  expect(lost).toHaveBeenCalledWith('stopped');
});

it('hands the frame worker a port of its own and tells it when the store is lost', async () => {
  const states = new MessageChannel(), saved = new MessageChannel();
  supplyWorkers(() => ({ terminate() {}, postMessage() {} }));
  connectWork({ workState: 'visible', statePort: states.port2, savedPort: saved.port2 });
  const { shelf } = work(), asked = new Promise(done => { saved.port1.onmessage = done; });
  const waiting = shelf!.through('tile', () => Promise.resolve({ made: 3 }));
  await asked;
  states.port1.postMessage({ shelfLost: 'stopped' });
  expect(await waiting).toEqual({ made: 3 });
  for (const { port1, port2 } of [states, saved]) { port1.close(); port2.close(); }
});

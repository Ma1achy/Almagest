import { afterEach, expect, it, vi } from 'vitest';
import { heldFile, wasmCore } from '../../../../src/core/loading/wasm';
import { workerFaults } from '../../../../src/core/workers/spawn';

afterEach(() => vi.unstubAllGlobals());

it('reports the lost file, shares the request and accepts a later successful load', async () => {
  const bytes = Uint8Array.of(1, 2, 3).buffer;
  const fetch = vi.fn().mockResolvedValueOnce({ ok: false, status: 404 }).mockResolvedValueOnce({ ok: true, arrayBuffer: async () => bytes });
  vi.stubGlobal('document', {});
  vi.stubGlobal('fetch', fetch);
  const file = heldFile('ground', () => new URL('ground.wasm', import.meta.url)), ready = vi.fn();
  expect(file.here(ready)).toBe(false);
  await expect(file.soon()).resolves.toMatchObject({ ok: false, error: { kind: 'http', status: 404 } });
  expect(fetch).toHaveBeenCalledOnce();
  expect(ready).not.toHaveBeenCalled();
  expect(workerFaults.some(text => text.includes('Could not load the maker "ground"') && text.includes('404'))).toBe(true);
  await file.soon();
  expect(file.bytes()).toEqual({ ok: true, value: bytes });
});

it('distinguishes premature reads, worker HTTP failures and missing local tables', () => {
  const file = heldFile('ice', () => new URL('missing.bin', import.meta.url));
  expect(file.bytes()).toMatchObject({ ok: false, error: { kind: 'read', name: 'ice' } });
  vi.stubGlobal('XMLHttpRequest', class { status = 403; open() {} send() {} });
  expect(file.bytes()).toMatchObject({ ok: false, error: { kind: 'http', status: 403 } });
  vi.stubGlobal('document', {});
  expect(file.bytes()).toMatchObject({ ok: false, error: { kind: 'pending' } });
});

it('keeps a failed read out of the cache and names invalid programs', async () => {
  vi.stubGlobal('document', {});
  const cause = Error('body cut short');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: true, arrayBuffer: () => Promise.reject(cause) })
    .mockResolvedValueOnce({ ok: true, arrayBuffer: async () => new ArrayBuffer(3) }));
  const core = wasmCore('test', () => new URL('test.wasm', import.meta.url), 'test');
  expect(await core.soon()).toMatchObject({ ok: false, error: { kind: 'read', cause } });
  expect(await core.soon()).toMatchObject({ ok: false, error: { kind: 'program', name: 'test' } });
});

it('reports an interrupted request and makes a new request on demand', async () => {
  const cause = new TypeError('offline');
  const fetch = vi.fn().mockRejectedValueOnce(cause).mockResolvedValueOnce({ ok: true, arrayBuffer: async () => new ArrayBuffer(2) });
  vi.stubGlobal('document', {});
  vi.stubGlobal('fetch', fetch);
  const table = heldFile('planet river', () => new URL('planet.bin', import.meta.url));
  expect(await table.soon()).toMatchObject({ ok: false, error: { kind: 'read', name: 'planet river', cause } });
  expect(await table.soon()).toEqual({ ok: true, value: undefined });
  expect(table.loaded().byteLength).toBe(2);
});

it('rejects a valid program without the memory all makers require', async () => {
  vi.stubGlobal('document', {});
  // source: WebAssembly binary format, magic and version of an empty module
  const bytes = Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, arrayBuffer: async () => bytes.buffer }));
  const core = wasmCore('empty', () => new URL('empty.wasm', import.meta.url), 'test');
  expect(await core.soon()).toMatchObject({ ok: false, error: { kind: 'program', name: 'empty' } });
});

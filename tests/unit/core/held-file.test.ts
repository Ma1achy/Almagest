import { afterEach, expect, it, vi } from 'vitest';
import { heldFile } from '../../../src/core/wasm';
import { workerFaults } from '../../../src/core/spawn';

afterEach(() => vi.unstubAllGlobals());

it('reports the lost file, shares the request and accepts a later successful load', async () => {
  const bytes = Uint8Array.of(1, 2, 3).buffer;
  const fetch = vi.fn().mockResolvedValueOnce({ ok: false, status: 404 }).mockResolvedValueOnce({ ok: true, arrayBuffer: async () => bytes });
  vi.stubGlobal('document', {});
  vi.stubGlobal('fetch', fetch);
  const file = heldFile('ground', () => new URL('ground.wasm', import.meta.url)), ready = vi.fn();
  expect(file.here(ready)).toBe(false);
  await expect(file.soon()).rejects.toThrow('404');
  expect(fetch).toHaveBeenCalledOnce();
  expect(ready).not.toHaveBeenCalled();
  expect(workerFaults.some(text => text.includes('Could not load the maker "ground"') && text.includes('404'))).toBe(true);
  await file.soon();
  expect(file.bytes()).toBe(bytes);
});

import { afterEach, expect, it, vi } from 'vitest';
import { workerFaults } from '../../../../src/core/workers/spawn';
import { readBits, BitReader } from '../../../../src/names/picture/bits';
import { decodePng, encodePng } from '../../../../src/names/picture/png';
import { answer } from '../../../../src/names/picture/worker';
import { encodeQr } from '../../../../src/names/print/qr';
import { strip } from '../../../../src/names/print/strip';
import { valueOf } from '../value';

const picture = { width: 1, height: 1, data: new Uint8ClampedArray(4) };
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('identifies the first missing bits and oversized addresses', () => {
  expect(readBits(new BitReader(Uint8Array.of(1)).big(9))).toEqual({ ok: false, error: { kind: 'short', at: 0, bits: 9 } });
  expect(strip(new Uint8Array(1000))).toMatchObject({ ok: false, error: { kind: 'strip' } });
  expect(encodeQr('A'.repeat(10000))).toMatchObject({ ok: false, error: { kind: 'qr' } });
});

it('sends a failed compressor back to the caller', async () => {
  vi.stubGlobal('CompressionStream', class { constructor() { throw Error('compression unavailable'); } });
  const send = vi.fn();
  await answer({ id: 2, do: 'mark', record: null, picture }, send);
  expect(send).toHaveBeenCalledWith({ id: 2, error: 'Could not compress the picture' });
});

it('rejects data that expands beyond the declared picture', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const file = valueOf(await encodePng({ ...picture, width: 2, data: new Uint8ClampedArray(8) }));
  new DataView(file.buffer).setUint32(16, 1);
  expect(await decodePng(file)).toBeNull();
  expect(workerFaults.join()).toContain('The picture is larger than it says');
});

it('closes a bitmap on canvas refusal and names the failure', async () => {
  const close = vi.fn(), send = vi.fn();
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close }));
  vi.stubGlobal('OffscreenCanvas', class { getContext() { return null; } });
  await answer({ id: 3, do: 'read', file: new ArrayBuffer(10) }, send);
  expect(send).toHaveBeenCalledWith({ id: 3, error: 'The browser could not read the picture' });
  expect(close).toHaveBeenCalledOnce();
});

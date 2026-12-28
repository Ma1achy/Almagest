import { afterEach, expect, it, vi } from 'vitest';
import { workerFaults } from '../../../../../src/core/workers/spawn';
import { drawings } from '../../../../../src/engine/render/drawn/paint/resources';
import { recordGif, type GifRecording } from '../../../../../src/engine/render/drawn/lines/page/record';
import { gifFile } from '../../../../../src/engine/render/drawn/page/export';

afterEach(() => vi.unstubAllGlobals());

it('names a missing drawing or unreadable drawing record and closes a failed bitmap', async () => {
  const close = vi.fn();
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close }));
  vi.stubGlobal('OffscreenCanvas', class { getContext() { throw Error('no canvas'); } });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: false, status: 404 })
    .mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce({ ok: true, json: async () => JSON.parse('{') })
    .mockResolvedValueOnce({ ok: true, blob: async () => new Blob() }));
  expect(await drawings('/', ['ink'])).toMatchObject({ ok: false, error: { kind: 'response', url: '/ink.png', status: 404 } });
  expect(await drawings('/', ['pen'])).toMatchObject({ ok: false, error: { kind: 'download', url: '/pen.png' } });
  expect(await drawings('/', [], ['lines'])).toMatchObject({ ok: false, error: { kind: 'decode', url: '/lines.json' } });
  expect(await drawings('/', ['paper'])).toMatchObject({ ok: false, error: { kind: 'decode', url: '/paper.png' } });
  expect(close).toHaveBeenCalledOnce();
});

it('reports busy, frame and encoder errors, and releases the recorder after cleanup fails', async () => {
  const source = { width: 1, height: 1, frame: async () => new Uint8ClampedArray(4) };
  const rec: GifRecording = { frames: 1, end: 1, speed: 6, ink: [0, 0, 0], paper: [255, 255, 255], mode: 'ramp' };
  const encode = () => Uint8Array.of(1);
  const first = recordGif(source, rec, encode, undefined, () => { throw Error('cleanup'); });
  expect(await recordGif(source, rec, encode)).toMatchObject({ ok: false, error: { kind: 'busy' } });
  expect((await first).ok).toBe(true);
  expect(workerFaults).toContain('Could not restore the drawing\nError: cleanup');
  expect(await recordGif(source, { ...rec, frames: 0 }, encode)).toMatchObject({ ok: false, error: { kind: 'frames' } });
  expect(await recordGif(source, rec, () => { throw Error('encoder'); })).toMatchObject({ ok: false, error: { kind: 'encoding' } });
  expect(await gifFile({ ...source, frames: 1, seconds: 1, settings: { mode: 'chalk' },
    at: async () => { throw Error('lost frame'); }, ink: source.frame, encode })).toMatchObject({ ok: false, error: { kind: 'frame' } });
  expect((await recordGif(source, rec, encode)).ok).toBe(true);
});

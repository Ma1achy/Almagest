import { afterEach, expect, it, vi } from 'vitest';
import { findPlace } from '../../../../src/app/measure/routes/places.dev';
import { Toy } from '../../../../src/app/measure/bench/toy.gpu';
import { footsteps } from '../../../../src/app/measure/bench/proof/feet.dev';
import { read } from '../../../../src/app/measure/schema.dev';
import { difference, differencePicture, eyeError, flicker, ghosting } from '../../../../src/app/measure/capture/picture.dev';

afterEach(() => vi.unstubAllGlobals());

it('refuses unknown places and unreadable measurement files', () => {
  expect(findPlace('unknown')).toMatchObject({ ok: false, error: { kind: 'place', id: 'unknown' } });
  expect(read('{')).toMatchObject({ ok: false, error: { kind: 'json' } });
});

it('rejects mismatched sizes before reading pixel data', () => {
  const first = { width: 1, height: 1, data: new Uint8Array(4) }, next = { ...first, width: 2 };
  for (const result of [difference(first, next), eyeError(first, next), differencePicture(first, next),
    flicker(first, first, first, next), ghosting(first, first, next, first)]) {
    expect(result).toMatchObject({ ok: false, error: { kind: 'size', width: 2 } });
  }
});

it('reports a refused adapter or device and releases a failed setup', async () => {
  const destroy = vi.fn(), device = { destroy };
  const requestDevice = vi.fn().mockRejectedValueOnce(Error('busy')).mockResolvedValueOnce(device);
  const adapter = { requestDevice, features: new Set() };
  const requestAdapter = vi.fn().mockResolvedValueOnce(null).mockResolvedValue(adapter);
  vi.stubGlobal('navigator', { gpu: { requestAdapter } });
  const canvas = { getContext: () => null } as unknown as HTMLCanvasElement;
  for (const kind of ['adapter', 'device', 'setup']) {
    expect(await Toy.open(canvas, vi.fn())).toMatchObject({ ok: false, error: { kind } });
  }
  expect(destroy).toHaveBeenCalledOnce();
});

it('reports missing ground or a missing wall and removes the test building', async () => {
  const drop = vi.fn(), things = { put: vi.fn(), drop };
  const renderer = { solids: { about: () => [] }, inspection: { land: {} }, things };
  const solid = { frame: { id: 'ground/a' }, ground: { id: 'ground' }, radius: 1e6, height: () => 0 };
  const visit = { session: { renderer, flightFrames: () => ({ solid: [solid] }), clock: { now: 0n } },
    look: vi.fn(), draw: vi.fn() } as unknown as Parameters<typeof footsteps>[0];
  expect(await footsteps(visit)).toMatchObject({ ok: false, error: { kind: 'ground' } });
  Object.assign(renderer.inspection.land, { under: { n: [1, 0, 0], sphere: { id: 'a', gravity: 1 } } });
  expect(await footsteps(visit)).toMatchObject({ ok: false, error: { kind: 'wall' } });
  expect(things.put.mock.calls[0]?.[1]).toMatchObject({ id: 'laid-building' });
  expect(things.put.mock.calls[0]?.[1]).not.toHaveProperty('gpu');
  expect(drop).toHaveBeenCalledOnce();
});

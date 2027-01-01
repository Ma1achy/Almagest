import { expect, it, vi } from 'vitest';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { BareRenderer } from '../../../../../src/engine/render/frame/render.gpu';
import { DEBUG } from '../../../../../src/engine/run/config/debug-overlay';

it('keeps the frame worker across device loss, discards the old reply and asks for complete rows', () => {
  const worker = { postMessage: vi.fn(), terminate: vi.fn(), onmessage: (_event: unknown) => {} };
  const parts = { font: {}, worker: vi.fn(() => worker), learn: vi.fn() };
  const open = () => {
    const host = { see: () => false, aim: () => {}, picture: { needs: () => false, laidRows: () => 0 }, view: { nowS: 0 }, light: { observe: () => false } };
    return new BareRenderer(host as never, {} as never, parts as never, {} as never);
  };
  const scene = universeFrame(), visit = { camera: defaultCamera(), debug: DEBUG, address: scene.id,
    clock: { now: 0n }, flightFrames: () => ({ scene, known: [] }) };
  const before = open();
  before.render(visit, false, 1);
  const kept = before.detach()!;
  before.destroy();
  expect(worker.terminate).not.toHaveBeenCalled();
  worker.onmessage({ data: { wake: true, news: 'map' } });
  expect(parts.learn).toHaveBeenCalledWith('map');
  const after = open();
  after.resume(kept);
  after.render(visit, false, 2);
  worker.onmessage({ data: { coarse: false, reading: {} } });
  expect(after.answer).toBeUndefined();
  expect(parts.worker).toHaveBeenCalledOnce();
  expect(worker.postMessage).toHaveBeenCalledTimes(2);
  expect(worker.postMessage.mock.calls[1]![0].font).toEqual({});
  after.destroy();
  expect(worker.terminate).toHaveBeenCalledOnce();
});

it('carries hidden state on the first message before the worker can dispatch guesses', async () => {
  const { FrameWorker } = await import('../../../../../src/engine/run/jobs/frame');
  const worker = { postMessage: vi.fn(), terminate: vi.fn() };
  const link = new FrameWorker({ worker: () => worker } as never);
  link.send({} as never, 'hidden');
  const [request, transfer] = worker.postMessage.mock.calls[0]!;
  try {
    expect(request.workState).toBe('hidden');
    expect(transfer).toHaveLength(2);
    expect(transfer[0]).toBe(request.statePort);
    expect(transfer[1]).toBe(request.chipPort);
  } finally { request.statePort.close(); request.chipPort.close(); link.close(); }
});

it('reports a failed request copy and leaves no frame to drain', async () => {
  const { FrameWorker } = await import('../../../../../src/engine/run/jobs/frame');
  const worker = { postMessage: () => structuredClone({ invalid() {} }), terminate: vi.fn() };
  const link = new FrameWorker({ worker: () => worker } as never);
  try {
    expect(link.send({} as never)).toMatchObject({ ok: false, error: { kind: 'frame-copy' } });
    link.detach();
    expect(link.draining).toBe(false);
  } finally { link.close(); }
});

it('sends workState without crashing when MessageChannel returns non-transferable stub ports', async () => {
  vi.stubGlobal('MessageChannel', class {
    port1 = { onmessage: null };
    port2 = { postMessage() {} };
  });
  try {
    const { FrameWorker } = await import('../../../../../src/engine/run/jobs/frame');
    const worker = { postMessage: vi.fn(), terminate: vi.fn() };
    const link = new FrameWorker({ worker: () => worker } as never);
    const sent = link.send({ address: 'web' }, 'visible');
    expect(sent.ok).toBe(true);
    expect(worker.postMessage).toHaveBeenCalledWith({ address: 'web', workState: 'visible' });
    link.close();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('keeps the opening of a place that comes before there is a picture to hear it', async () => {
  const { FrameWorker } = await import('../../../../../src/engine/run/jobs/frame');
  const worker = { postMessage: vi.fn(), terminate: vi.fn(), onmessage: (_: { data: unknown }) => {} }, learn = vi.fn(), heard: unknown[] = [];
  const link = new FrameWorker<{ reading: unknown; coarse: boolean }, string>({ worker: () => worker, learn } as never);
  worker.onmessage({ data: { wake: true, news: 'stars' } });
  worker.onmessage({ data: { opened: 'home' } });
  link.attach(message => { heard.push(message); });
  expect(learn).toHaveBeenCalledExactlyOnceWith('stars');
  expect(heard).toEqual([{ opened: 'home' }]);
  link.detach();
  link.attach(message => { heard.push(message); });
  expect(heard).toHaveLength(1);
  link.close();
});

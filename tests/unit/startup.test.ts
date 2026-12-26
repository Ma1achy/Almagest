import { afterEach, expect, it, vi } from 'vitest';
import { start } from '../../src/app/start';
import { Fade } from '../../src/app/fade';
import { startReport } from '../../src/app/start-times';
import { defaultCamera } from '../../src/core/camera';
import { catalogueWorker, discardCatalogues, startCatalogues } from '../../src/engine/catalogues';
import { bakePipe } from '../../src/engine/gpu/bake';
import { takeDevice } from '../../src/engine/gpu/first';
import { recordBuild } from '../../src/core/build';
import { Wait } from '../../src/ui/wait';

const hired: Port[] = [];
class Port {
  onmessage?: (e: {data: unknown}) => void;
  postMessage = vi.fn();
  terminate = vi.fn();
  addEventListener = vi.fn();
  constructor() { hired.push(this); }
  send(data: unknown) { this.onmessage?.({ data }); }
}
const job = (key: string) => ({ key, params: {} as never, reuseStars: false });

afterEach(() => {
  discardCatalogues();
  takeDevice()?.discard();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  hired.length = 0;
});

it('asks for one device and both catalogues before the engine, and reuses the first pipeline', async () => {
  const pipe = vi.fn(async () => ({})), device = { createShaderModule: vi.fn(), createComputePipelineAsync: pipe };
  const adapter = { features: new Set(), limits: new Proxy({}, { get: () => 2 ** 30 }), requestDevice: vi.fn(async () => device) };
  const requestAdapter = vi.fn(async () => adapter);
  vi.stubGlobal('navigator', { gpu: { requestAdapter }, hardwareConcurrency: 8 });
  vi.stubGlobal('Worker', Port);
  const stop = start({ hash: '', search: '?scenario=spiral' });
  expect(requestAdapter).toHaveBeenCalledTimes(1);
  expect(hired).toHaveLength(2);
  expect(hired[0]!.postMessage).toHaveBeenCalledWith({ scenario: 'spiral', trace: true });
  const d = (await takeDevice()!.device)!;
  expect(pipe).toHaveBeenCalledTimes(1);
  await bakePipe(d);
  expect(pipe).toHaveBeenCalledTimes(1);
  expect(takeDevice()).toBeUndefined();
  hired[0]!.send({ starting: 'one' });
  hired[0]!.send({ key: 'one', data: {} });
  const full = catalogueWorker(false, vi.fn());
  const got = full.onmessage = vi.fn();
  full.postMessage(job('one'));
  stop();
  await Promise.resolve();
  expect(got).toHaveBeenCalledWith({ data: { key: 'one', data: {} } });
  expect(hired[0]!.postMessage).toHaveBeenCalledTimes(1);
  expect(hired[0]!.terminate).not.toHaveBeenCalled();
  expect(hired[1]!.terminate).toHaveBeenCalledOnce();
  full.terminate();
});

it('replaces a mismatched start even when the engine asks before the first reply', () => {
  vi.stubGlobal('navigator', { gpu: {}, hardwareConcurrency: 2 });
  vi.stubGlobal('Worker', Port);
  startCatalogues(null);
  const full = catalogueWorker(false, vi.fn()), got = full.onmessage = vi.fn();
  full.postMessage(job('other'));
  expect(hired).toHaveLength(1);
  hired[0]!.send({ starting: 'first' });
  expect(hired[0]!.terminate).toHaveBeenCalledOnce();
  expect(hired[1]!.postMessage).toHaveBeenCalledWith(job('other'));
  expect(got).not.toHaveBeenCalled();
  full.terminate();
});

it('prepares only the four FlatHost pipelines for a bare start and reuses them on its first device', async () => {
  const { flatPipelines } = await import('../../src/engine/flat');
  const render = vi.fn(async (_d: GPURenderPipelineDescriptor) => ({}));
  const device = { createShaderModule: vi.fn(), createRenderPipelineAsync: render, createComputePipelineAsync: vi.fn() };
  const adapter = { features: new Set(), limits: new Proxy({}, { get: () => 2 ** 30 }), requestDevice: vi.fn(async () => device) };
  const requestAdapter = vi.fn(async () => adapter);
  vi.stubGlobal('navigator', { gpu: { requestAdapter, getPreferredCanvasFormat: () => 'bgra8unorm' } });
  vi.stubGlobal('Worker', Port);
  const stop = start({ hash: '', search: '?bare=1&scenario=spiral' });
  const d = (await takeDevice()!.device)!;
  await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(4));
  await flatPipelines(d, 'bgra8unorm');
  expect(render.mock.calls.map(([p]) => p.label)).toEqual(['Patches', 'Lines', 'Marks', 'Letters']);
  expect(device.createComputePipelineAsync).not.toHaveBeenCalled();
  expect(requestAdapter).toHaveBeenCalledOnce();
  expect(hired).toHaveLength(0);
  stop();
});

it('does not keep answers under an unknown or dirty build', () => {
  for (const dirty of [true, false, null]) {
    vi.stubGlobal('__ALMAGEST_BUILD_SOURCE__', { mode: 'build', dirty, commit: '123456789' });
    expect(recordBuild()).toBe(dirty === false ? '123456789' : '');
  }
  vi.stubGlobal('__ALMAGEST_BUILD_SOURCE__', { mode: 'development' });
  expect(recordBuild()).toBe('');
});

it('fades only a matching coarse view and drops the copy when the view changes', () => {
  vi.useFakeTimers();
  const still = { style: { opacity: '' }, getContext: () => ({ drawImage: vi.fn() }), remove: vi.fn() };
  vi.stubGlobal('document', { createElement: () => still });
  const scene = { width: 320, height: 160, after: vi.fn() };
  const fade = new Fade(scene as never, vi.fn(), () => false), camera = defaultCamera(320, 160);
  fade.drawn(true, 1, camera);
  expect(scene.after).toHaveBeenCalledWith(still);
  fade.drawn(false, 1, camera);
  expect(still.style.opacity).toBe('0');
  vi.runAllTimers();
  expect(still.remove).toHaveBeenCalledOnce();
  fade.drawn(true, 2, camera);
  fade.drawn(false, 2, { ...camera, width: 640 });
  expect(still.remove).toHaveBeenCalledTimes(2);
});

it('remembers a real picture even if the menu has already opened', () => {
  const state = new Map<string, string>();
  const store = { getItem: (k: string) => state.get(k) ?? null, setItem: (k: string, v: string) => state.set(k, v) };
  const first = new Wait(() => 0, store);
  first.begin();
  first.stop();
  expect(first.visited).toBe(false);
  first.stands();
  const next = new Wait(() => 1, store);
  expect(next.visited).toBe(true);
  expect(next.bar).toBeNull();
});

it('reports request order and both byte counts without recording a place or URL', () => {
  vi.stubGlobal('performance', { getEntriesByType: (type: string) => type === 'resource' ? [
    { name: 'https://example.com/assets/boot.js?seed=7', startTime: 20, responseEnd: 25, transferSize: 7, decodedBodySize: 14, initiatorType: 'fetch' },
    { name: 'data:image/png;base64,somebody' },
  ] : [] });
  expect(startReport().files).toEqual([{ file: 'boot.js', startMs: 20, endMs: 25, by: 'fetch', transferred: 7, bytes: 14 }]);
});

import { afterEach, expect, it, vi } from 'vitest';
import { mockGpuDevice, recording } from './gpu';
import { findScenario, MEASURED, PRESETS } from './presets';
import { loadWasm, loadWasmBytes } from './wasm';
import { fakeWorkerClass, stubRecordingWorker } from './worker';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

// source: WebAssembly binary format minimal module exporting 1-page memory and "two() -> i32 { 2 }"
const MINIMAL_WASM = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
  0x01, 0x05, 0x01, 0x60, 0x00, 0x01, 0x7f,
  0x03, 0x02, 0x01, 0x00,
  0x05, 0x03, 0x01, 0x00, 0x01,
  0x07, 0x10, 0x02,
  0x06, 0x6d, 0x65, 0x6d, 0x6f, 0x72, 0x79, 0x02, 0x00,
  0x03, 0x74, 0x77, 0x6f, 0x00, 0x00,
  0x0a, 0x06, 0x01, 0x04, 0x00, 0x41, 0x02, 0x0b,
]);

it('provides measured presets and scenarios from one helper', () => {
  expect(MEASURED.spiral).toBe(PRESETS.spiral);
  expect(PRESETS.spiral.generator).toBe('measured');
  expect(findScenario('milky_way').params.generator).toBe('measured');
});

it('loads WebAssembly modules from bytes or disk paths', () => {
  const fromBytes = loadWasmBytes<{ two(): number }>(MINIMAL_WASM);
  expect(fromBytes.two()).toBe(2);
  const fromFile = loadWasm<{ room(n: number): number }>(new URL('../../../src/kinds/land/weather/weather.wasm', import.meta.url));
  expect(typeof fromFile.room).toBe('function');
});

it('provides mock GPU device, recording proxy, and fake worker doubles', () => {
  const gpu = mockGpuDevice(true);
  expect(gpu.device.features.has('timestamp-query')).toBe(true);
  const proxy = recording<GPUQueue>({ submit() {} });
  expect(() => (proxy as unknown as { writeBuffer(): void }).writeBuffer()).toThrow(/Record the graphics member/);

  const rec = stubRecordingWorker<{ ping: number }, { pong: number }>();
  const w = new Worker(new URL('file:///test.worker.ts'));
  const got: number[] = [];
  w.onmessage = (e) => got.push((e as MessageEvent<{ pong: number }>).data.pong);
  w.postMessage({ ping: 3 });
  expect(rec.sent).toEqual([{ ping: 3 }]);
  rec.deliver({ pong: 4 });
  expect(got).toEqual([4]);

  const replies: string[] = [];
  const Custom = fakeWorkerClass<string, string>((msg, port) => port.onmessage?.({ data: msg.toUpperCase() }));
  const c = new Custom();
  c.onmessage = (e) => replies.push(e.data);
  c.postMessage('hi');
  expect(replies).toEqual(['HI']);
});

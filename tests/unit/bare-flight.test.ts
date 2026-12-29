import { afterEach, expect, it, vi } from 'vitest';
import { bareFlight } from '../../src/app/bare-flight';
import { pictureMode } from '../../src/app/bare-picture';
import { playFlight } from '../../src/app/live-flight';
import type { FlightRequest } from '../../src/app/flight.worker';
import { defaultCamera } from '../../src/core/camera';
import { BareRenderer } from '../../src/engine/bare';
import { FlatHost, FlatScene } from '../../src/engine/flat';
import type { GpuContext } from '../../src/engine/gpu/context';
import { bareParts } from '../../src/session/bare/parts';
import type { RendererSession } from '../../src/session/renderer-session';
import { GLYPHS } from '../../src/ui/dots';
import { flightFrames } from '../../src/universe/scene-frames';
import { simulated } from './bare-device';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function page(live = false) {
  const { canvas, device, draw, submit, encoder } = simulated(true);
  const host = await FlatHost.create(device, canvas);
  const flat = new BareRenderer(host, { lease: { device }, things: {}, submitted() {} } as unknown as GpuContext, bareParts(GLYPHS));
  const session = { renderer: { flat, device }, uncapped: true } as unknown as RendererSession;
  const sent: FlightRequest[] = [];
  let worker!: LocalWorker;
  class LocalWorker {
    constructor() { worker = this; }
    onmessage!: (event: {data: unknown}) => void;
    postMessage(data: FlightRequest) { sent.push(data); }
    terminate() {}
  }
  vi.stubGlobal('Worker', LocalWorker);
  const preparing = bareFlight(session, 3, 2, 30, live ? () => {} : undefined);
  expect(sent[0]).toMatchObject({ width: 3, height: 2, fps: 30, live });
  const send = (data: unknown) => worker.onmessage({ data });
  send({ marks: new Uint32Array(24) });
  send({ last: 100 });
  const flight = await preparing;
  const sendFrame = (frame: number, late = 0) => {
    const scene = new FlatScene(), frames = flightFrames(1);
    scene.space(frames.scene);
    send({ camera: defaultCamera(3, 2), frames, spaces: scene.spaces, edits: scene.take([]), workerMs: 8,
      row: { frame, late, lines: [], galaxies: 2, cells: 1, patches: 0, things: 0, stars: 0 } });
  };
  return { flight, session, flat, draw, submit, encoder, sent, send, sendFrame };
}

it('waits for the requested submission and timestamp, then encodes only the last host texture', async () => {
  const { flight, flat, session, draw, submit, encoder, sent, sendFrame } = await page();
  expect(session.scriptedRafActive).toBe(true);
  expect(flight.ready()).toBe(true);
  expect(() => flight.move(101)).toThrow();
  await expect(flight.read()).rejects.toThrow();
  flight.move(7);
  expect(flight.ready()).toBe(false);
  expect(() => flight.move(8)).toThrow();
  sendFrame(7);
  expect(flight.ready()).toBe(false);
  await new Promise<void>(resolve => setImmediate(resolve));
  expect(flight.ready()).toBe(true);
  expect(draw.mock.calls).toEqual([[4, 2]]);
  const texture = flat.host.latest!;
  Object.assign(texture, { format: 'bgra8unorm' });
  const copy = vi.fn(), putImageData = vi.fn();
  Object.assign(encoder, { copyTextureToBuffer: copy });
  vi.stubGlobal('ImageData', class { constructor(readonly data: Uint8ClampedArray) {} });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ putImageData }),
    toDataURL: () => 'data:image/png;base64,encoded' }) });
  const { row, png } = await flight.read();
  expect(row).toMatchObject({ frame: 7, late: 0, chipMs: 1.25, workerMs: 8 });
  expect(row.pageMs).toBeGreaterThanOrEqual(0);
  expect(row.lines[2]).toContain('Chip 1.25 ms');
  expect(png).toBe('encoded');
  expect(putImageData).toHaveBeenCalledOnce();
  expect(copy.mock.calls[0]![0].texture).toBe(texture);
  expect(copy.mock.calls[0]![1].bytesPerRow).toBe(256);
  expect(draw).toHaveBeenCalledOnce();
  expect(submit).toHaveBeenCalledTimes(2);
  flight.move(8);
  expect(sent.at(-1)).toMatchObject({ index: 8, previous: { frame: 7, chipMs: 1.25 } });
  flat.destroy();
});

it('plays the real elapsed path, skipping busy instants and reporting late work without waiting', async () => {
  expect(pictureMode(new URLSearchParams('flight=1&uncapped=1'))).toMatchObject({ bare: true, uncapped: true });
  const { flight, flat, session, sent, sendFrame } = await page(true);
  const tick = playFlight(flight, 30);
  tick(500);
  tick(700);
  expect(session.scriptedRafActive).toBe(false);
  expect(sent).toHaveLength(2);
  expect(flat.saturated).toBe(true);
  sendFrame(0, 15);
  expect(flight.row?.late).toBe(15);
  tick(1500);
  sendFrame(30);
  expect(flat.saturated).toBe(true);
  await Promise.resolve();
  expect(flat.saturated).toBe(false);
  tick(5000);
  sendFrame(100);
  tick(6000);
  expect(sent.slice(1).map(r => 'index' in r && r.index)).toEqual([0,30,100]);
  await expect(flight.read()).rejects.toThrow();
  flat.destroy();
});

it('propagates a worker fault instead of reporting readiness', async () => {
  const { flight, send, flat } = await page();
  flight.move(1);
  send({ error: 'Cell failed' });
  await Promise.resolve();
  expect(() => flight.ready()).toThrow('Cell failed');
  flat.destroy();
});

it('splits a catalogue at the binding limit and draws only delivered rows, without replacing the marks', async () => {
  const { canvas, device, draw, write } = simulated();
  Object.assign(device.limits, { maxStorageBufferBindingSize: 96 });
  const host = await FlatHost.create(device, canvas);
  host.catalogue.add(new Uint32Array(60), 12);
  const scene = new FlatScene(), frames = flightFrames(1);
  scene.space(frames.scene);
  const camera = defaultCamera(640, 360);
  host.catalogue.count = 3;
  host.draw(scene, camera, frames);
  expect(draw.mock.calls).toEqual([[4,2], [4,1]]);
  write.mockClear();
  host.catalogue.count = 5;
  host.draw(scene, camera, frames);
  expect(write).not.toHaveBeenCalled();
  expect(draw.mock.calls.slice(2)).toEqual([[4,2], [4,2], [4,1]]);
  host.destroy();
});

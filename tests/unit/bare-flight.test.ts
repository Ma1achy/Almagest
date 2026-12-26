import { afterEach, expect, it, vi } from 'vitest';
import { bareFlight } from '../../src/app/bare-flight';
import { pictureMode } from '../../src/app/bare-picture';
import { playFlight } from '../../src/app/live-flight';
import type { FlightRequest } from '../../src/app/flight.worker';
import { defaultCamera } from '../../src/core/camera';
import { BareRenderer } from '../../src/engine/bare';
import { FlatHost, FlatScene } from '../../src/engine/flat';
import type { GpuContext } from '../../src/engine/gpu/context';
import { Hosts, type FlatFrame } from '../../src/engine/hosts';
import { bareParts } from '../../src/session/old-stage/parts';
import type { RendererSession } from '../../src/session/renderer-session';
import { GLYPHS } from '../../src/ui/dots';
import { flightFrames } from '../../src/universe/scene-frames';
import { simulated } from './bare-device';

vi.mock('../../src/session/universe-flight', () => ({ universeFlight: () => ({ step: (frame: number) => frame }) }));
vi.mock('../../src/session/flight-frame', async () => {
  const { defaultCamera } = await import('../../src/core/camera');
  const { flightFrames } = await import('../../src/universe/scene-frames');
  return { flightFrame: (_: unknown, frame: number, width: number, height: number) =>
    ({ camera: { ...defaultCamera(width, height), azDeg: frame }, frames: flightFrames(1) }) };
});

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function page(live = false) {
  const { canvas, device, draw, submit, encoder } = simulated(true);
  const host = await FlatHost.create(device, canvas);
  const hosts = new Hosts<FlatFrame>();
  hosts.add(host);
  const flat = new BareRenderer(host, { lease: { device }, submitted() {} } as unknown as GpuContext, bareParts(GLYPHS), hosts);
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
  send({ last: 100, route: {} });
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

it('draws every eye of the path without waiting and asks the worker for the newest alone', async () => {
  expect(pictureMode(new URLSearchParams('flight=1&uncapped=1'))).toMatchObject({ bare: true, uncapped: true });
  const { flight, flat, session, sent, sendFrame } = await page(true);
  const drawn = vi.spyOn(flat, 'draw'), eyes = () => drawn.mock.calls.map(([, camera]) => camera.azDeg);
  const asked = () => sent.slice(1).map(r => 'index' in r && r.index);
  const tick = playFlight(flight, 30);
  tick(500);
  tick(700);
  expect(session.scriptedRafActive).toBe(false);
  // Nothing can be shown before the first answer.
  expect(eyes()).toEqual([]);
  expect(asked()).toEqual([0]);
  sendFrame(0, 15);
  expect(flight.row?.late).toBe(15);
  expect(asked()).toEqual([0, 6]);
  for (let ms = 800; ms <= 1500; ms += 100) tick(ms);
  expect(eyes()).toEqual([9, 12, 15, 18, 21, 24, 27, 30]);
  expect(asked()).toEqual([0, 6]);
  expect(flat.saturated).toBe(true);
  await Promise.resolve();
  expect(flat.saturated).toBe(false);
  sendFrame(6);
  expect(asked()).toEqual([0, 6, 30]);
  tick(5000);
  expect(flight.drawn).toBe(100);
  sendFrame(30);
  expect(flight.row?.frame).toBe(30);
  sendFrame(100);
  // The end stands with its own answer.
  expect(eyes().slice(-2)).toEqual([100, 100]);
  expect(flight.row?.frame).toBe(100);
  tick(6000);
  expect(asked()).toEqual([0, 6, 30, 100]);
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

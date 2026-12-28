import { valueOf } from '../names/value';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../src/engine/render/camera/flight/state';
import { simulated } from './device';
import { FlatHost, FlatScene } from '../../../src/engine/render/debug-picture/pass.gpu';
import { runFrameLoop } from '../../../src/session/flight/frame-loop';
import { GLYPHS } from '../../../src/engine/render/drawing/dots';
import { flightFrames } from '../../../src/universe/time/scene-frames';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('submits one draw per kind, stays still, uploads one changed mark and only the camera when moving', async () => {
  const { canvas, device, submit, write, draw, pipeline, buffers } = simulated();
  const host = valueOf(await FlatHost.create(device, canvas));
  const scene = new FlatScene(GLYPHS), camera = defaultCamera(), frames = flightFrames(1);
  function render(y: number) {
    scene.clear();
    const f = scene.space(frames.scene);
    scene.mark(f, 0, 0, 0, 0xffffffff, 2);
    scene.mark(f, 1, y, 0, 0xffffffff, 2);
    scene.text(f, [1, 0, 0], 'Hi', 0xffffffff);
    scene.line(f, [0, 0, 0], [1, 0, 0], 0xffffffff);
    scene.triangle(f, [0, 0, 0], [0, 1, 0], [1, 1, 0], 0xffffffff);
    return host.draw(scene, camera, frames);
  }
  expect(render(0)).toBe(true);
  expect(draw.mock.calls).toEqual([[3], [2], [4, 2], [4, 2]]);
  for (const [pipe] of pipeline.mock.calls) {
    expect(pipe.depthStencil).toEqual({ format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater-equal' });
  }
  write.mockClear();
  expect(render(0)).toBe(false);
  expect(write).not.toHaveBeenCalled();
  expect(submit).toHaveBeenCalledTimes(1);
  expect(render(1)).toBe(true);
  expect(write).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ label: 'Marks' }), 48, expect.any(ArrayBuffer), 48, 48);
  write.mockClear();
  camera.width++;
  expect(render(1)).toBe(true);
  expect(write).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ label: 'Flat view' }), 0, expect.any(ArrayBuffer), 0, 96);
  expect(buffers).toHaveBeenCalledTimes(5);
  host.destroy();
});

it('rotates three offscreen targets, presents the latest once and can go back to the canvas', async () => {
  const { canvas, device, encoder } = simulated();
  const host = valueOf(await FlatHost.create(device, canvas));
  const scene = new FlatScene(), frames = flightFrames(1), camera = defaultCamera();
  host.offscreen = true;
  const pictures = [];
  for (let i = 0; i < 4; i++) {
    host.draw(scene, camera, frames, true);
    pictures.push(host.latest);
  }
  expect(new Set(pictures).size).toBe(3);
  expect(pictures[3]).toBe(pictures[0]);
  expect(encoder.copyTextureToTexture).not.toHaveBeenCalled();
  host.present();
  host.present();
  expect(encoder.copyTextureToTexture).toHaveBeenCalledOnce();
  host.offscreen = false;
  expect(host.draw(scene, camera, frames)).toBe(true);
  expect(host.latest).toBeUndefined();
  host.destroy();
});

it('runs independently of screen refresh, yields at two pictures in flight and stops when switched off', () => {
  const screen: FrameRequestCallback[] = [], next: (() => void)[] = [];
  vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('window', { addEventListener: vi.fn() });
  vi.stubGlobal('document', { addEventListener: vi.fn(), hidden: false });
  vi.stubGlobal('ResizeObserver', class { observe() {} });
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => screen.push(fn));
  vi.stubGlobal('MessageChannel', class {
    port1 = { onmessage: null! as () => void };
    port2 = { postMessage: () => next.push(this.port1.onmessage) };
  });
  const host = { offscreen: false, present: vi.fn() };
  let inFlight = 0;
  const flat = { ready: true, get saturated() { return inFlight >= 2; }, host, onFree: undefined as (() => void) | undefined };
  const s = { ready: true, flat, gpu: { setPaused: vi.fn(), faults: {} }, uncapped: true, wantsFrame: () => true } as unknown as Parameters<typeof runFrameLoop>[0];
  runFrameLoop(s, { clientWidth: 10, clientHeight: 10 } as HTMLCanvasElement, () => { inFlight++; });
  next.shift()!();
  next.shift()!();
  expect(inFlight).toBe(2);
  expect(host.offscreen).toBe(true);
  expect(next).toHaveLength(0);
  expect(screen).toHaveLength(1);
  screen.shift()!(0);
  expect(host.present).toHaveBeenCalledOnce();
  inFlight--;
  flat.onFree!();
  expect(next).toHaveLength(1);
  s.uncapped = false;
  next.shift()!();
  expect(next).toHaveLength(0);
  screen.shift()!(10);
  expect(host.offscreen).toBe(false);
  expect(flat.onFree).toBeUndefined();
});

it('reads the single pass timestamps asynchronously without waiting for a sample', async () => {
  const { canvas, device, encoder } = simulated(true);
  const host = valueOf(await FlatHost.create(device, canvas));
  const scene = new FlatScene();
  host.draw(scene, defaultCamera(), flightFrames(1));
  expect(encoder.resolveQuerySet).toHaveBeenCalledOnce();
  expect(host.time?.available).toBe(false);
  host.draw(scene, defaultCamera(), flightFrames(1), true);
  expect(encoder.resolveQuerySet).toHaveBeenCalledOnce();
  await Promise.resolve();
  expect(host.time?.ms).toBe(1.25);
  expect(host.time?.frame).toBe(1);
  expect(host.stats.frame).toBe(2);
  host.externalTiming = true;
  host.draw(scene, defaultCamera(), flightFrames(1), true);
  expect(encoder.resolveQuerySet).toHaveBeenCalledOnce();
  host.destroy();
});

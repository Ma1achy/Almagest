import { afterEach, expect, it, vi } from 'vitest';
import { stillLoading } from '../../src/app/bench/places';
import { bareReading, pictureMode } from '../../src/app/bare-picture';
import { defaultCamera } from '../../src/core/camera';
import type { BareAnswer, BareRequest } from '../../src/engine/bare-choice';
import { FlatHost, FlatScene } from '../../src/engine/flat';
import { RenderResources } from '../../src/engine/renderer';
import { RendererOwner } from '../../src/engine/renderer-owner';
import { bareParts } from '../../src/session/bare/parts';
import { runFrameLoop } from '../../src/session/frame-loop';
import { defaultSessionState, RendererSession } from '../../src/session/renderer-session';
import { GLYPHS } from '../../src/ui/dots';
import { flightFrames } from '../../src/universe/scene-frames';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function simulated(timestamps = false) {
  const draw = vi.fn(), submit = vi.fn(), write = vi.fn(), pipeline = vi.fn(async (_: GPURenderPipelineDescriptor) => ({ getBindGroupLayout: () => ({}) }));
  const pass = { setPipeline: vi.fn(), setBindGroup: vi.fn(), draw, end: vi.fn() };
  const encoder = { beginRenderPass: vi.fn(() => pass), finish: vi.fn(), resolveQuerySet: vi.fn(), copyBufferToBuffer: vi.fn(), copyTextureToTexture: vi.fn() };
  const texture = { createView: () => ({}), destroy: vi.fn() };
  const context = { configure: vi.fn(), unconfigure: vi.fn(), getCurrentTexture: () => texture };
  const canvas = { width: 0, height: 0, getContext: (kind: string) => kind === 'webgpu' ? context : null } as unknown as HTMLCanvasElement;
  const features = new Set(timestamps ? ['timestamp-query'] : []);
  const limits = { maxTextureDimension2D: 8192, maxBufferSize: 256 << 20, maxStorageBufferBindingSize: 128 << 20 };
  const buffers = vi.fn(({ size, label }: GPUBufferDescriptor) => ({ size, label, destroy: vi.fn(), mapAsync: async () => {},
    unmap: vi.fn(), getMappedRange: () => new BigUint64Array([2000000n, 3250000n]).buffer }));
  const device = {
    lost: new Promise(() => {}), features, limits, addEventListener: vi.fn(), destroy: vi.fn(),
    pushErrorScope: vi.fn(), popErrorScope: async () => null,
    createShaderModule: vi.fn(), createRenderPipelineAsync: pipeline, createBuffer: buffers,
    createBindGroup: vi.fn(), createTexture: ({ size }: { size: number[] }) => ({ ...texture, width: size[0], height: size[1] }), createCommandEncoder: () => encoder, createQuerySet: () => ({ destroy: vi.fn() }),
    queue: { submit, writeBuffer: write, onSubmittedWorkDone: async () => {} },
  };
  const requestAdapter = vi.fn(async () => ({ limits, features, requestDevice: async () => device }));
  vi.stubGlobal('navigator', { gpu: { requestAdapter, getPreferredCanvasFormat: () => 'bgra8unorm' } });
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4, QUERY_RESOLVE: 8, MAP_READ: 16 });
  vi.stubGlobal('GPUTextureUsage', { RENDER_ATTACHMENT: 1 });
  vi.stubGlobal('GPUMapMode', { READ: 1 });
  const sent: BareRequest[] = [];
  class TestWorker {
    onmessage!: (event: { data: BareAnswer }) => void;
    postMessage(message: BareRequest) { sent.push(structuredClone(message)); }
    terminate = vi.fn();
    constructor() { worker = this; }
  }
  let worker: TestWorker;
  vi.stubGlobal('Worker', TestWorker);
  const deliver = (data: BareAnswer) => worker.onmessage({ data });
  return { canvas, device: device as unknown as GPUDevice, submit, write, draw, pipeline, buffers, encoder, sent, deliver, requestAdapter };
}

it('submits one draw per kind, stays still, uploads one changed mark and only the camera when moving', async () => {
  const { canvas, device, submit, write, draw, pipeline, buffers } = simulated();
  const host = await FlatHost.create(device, canvas);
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
  expect(write).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ label: 'Flat view' }), 0, expect.any(ArrayBuffer), 0, 80);
  expect(buffers).toHaveBeenCalledTimes(5);
  host.destroy();
});

it('rotates three offscreen targets, presents the latest once and can go back to the canvas', async () => {
  const { canvas, device, encoder } = simulated();
  const host = await FlatHost.create(device, canvas);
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
  const renderer = { ready: true, flat, gpu: { setPaused: vi.fn(), faults: {} } };
  const s = { renderer, uncapped: true, wantsFrame: () => true } as unknown as RendererSession;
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
  const host = await FlatHost.create(device, canvas);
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

it('starts a Bare session without any photograph resources and selects real cells and stars on demand', async () => {
  const { canvas, pipeline, buffers, sent, deliver, submit } = simulated();
  const build = vi.spyOn(RenderResources.prototype, 'build');
  const picture = pictureMode(new URLSearchParams('bare=1'));
  const session = await RendererSession.create(canvas, () => {
    const initial = defaultSessionState(320, 240, 'spiral');
    Object.assign(initial.params, { qualityTier: 'laptop_32k', nStellar: 100, nDustEmit: 10, nFgStars: 10 });
    return initial;
  }, undefined, picture);
  const renderer = session.renderer;
  expect(renderer.bare).toBe(true);
  expect(session.frame(0)).toMatchObject({ held: true, waiting: true });
  expect(stillLoading(session)).toEqual(['selection']);
  expect(sent.length).toBe(1);
  expect(submit).not.toHaveBeenCalled();
  const first = sent[0]!;
  first.catalogue = new Float64Array([1, 2, 3]);
  const answer = vi.fn((data: BareAnswer) => deliver(structuredClone(data)));
  const scope = { onmessage: null! as (event: { data: BareRequest }) => void, postMessage: answer };
  vi.stubGlobal('self', scope);
  await import('../../src/session/bare/worker');
  scope.onmessage({ data: first });
  const result = answer.mock.calls[0]![0];
  expect(result.base).toBeInstanceOf(Uint32Array);
  expect(result.base!.byteLength).toBe(result.stars!.baseStarCount * 48);
  expect(result.dynamic!.byteLength).toBe(result.stars!.dynamicPrimCount * 48);
  expect([...renderer.heldStars()].map(b => b.byteLength)).toEqual([result.base!.byteLength, result.dynamic!.byteLength]);
  expect(result.visited).toBeGreaterThan(0);
  expect(result.galaxies).toBe(1);
  expect(first.viewChanged).toBe(true);
  expect(result.edits[2]!.count).toBeGreaterThan(1);
  expect(session.frame(1)).toMatchObject({ held: false, waiting: false });
  expect(stillLoading(session)).toEqual([]);
  expect(session.boot.firstFrameMs).toBeGreaterThan(0);
  expect(session.wantsFrame(2)).toBe(false);
  expect(session.frame(2)).toBeNull();
  const previous = submit.mock.calls.length;
  session.markDirty();
  session.frame(3);
  expect(submit).toHaveBeenCalledTimes(previous);
  expect(sent).toHaveLength(1);
  session.debug.showOctree = true;
  session.debug.octreeChannel = 'gas';
  session.markDirty();
  await Promise.resolve();
  session.frame(4);
  expect(sent[1]!.params).toBeUndefined();
  scope.onmessage({ data: sent[1]! });
  expect(answer.mock.calls[1]![0].tree!.nodes.length).toBeGreaterThan(0);
  expect(answer.mock.calls[1]![0].edits[2]).toBeUndefined();
  session.frame(5);
  expect(renderer.flat!.numbers.galaxies).toBe(1);
  expect(bareReading(renderer.flat!)).toContain('bytes written');
  scope.onmessage({ data: { ...sent[1]!, viewChanged: false } });
  expect(answer.mock.calls[2]![0].edits.every(row => !row)).toBe(true);
  expect(answer.mock.calls[2]![0].dynamic).toBeUndefined();
  expect(build).not.toHaveBeenCalled();
  expect(RenderResources).not.toHaveProperty('createHierarchy');
  expect(pipeline.mock.calls.map(([p]) => p.label)).toEqual(['Patches', 'Lines', 'Marks', 'Letters']);
  expect(buffers.mock.calls.map(([b]) => b.label)).toEqual(['Flat view', 'Marks', 'Patches', 'Lines', 'Letters']);
  renderer.gpu.close();
}, 30000);

it('changes picture on the same device and leaves the photographic path as the default', async () => {
  const { canvas, requestAdapter } = simulated();
  const build = vi.fn(), dispose = vi.fn();
  class Photo {
    build = build;
    dispose = dispose;
  }
  expect(pictureMode(new URLSearchParams()).bare).toBe(false);
  const owner = new RendererOwner(canvas, Photo as unknown as typeof RenderResources, false, bareParts(GLYPHS));
  await owner.init();
  expect(build).toHaveBeenCalledOnce();
  owner.setBare(true);
  await vi.waitFor(() => expect(owner.ready).toBe(true));
  expect(dispose).toHaveBeenCalledOnce();
  expect(owner.flat).toBeDefined();
  expect(build).toHaveBeenCalledOnce();
  owner.setBare(false);
  await vi.waitFor(() => expect(owner.ready).toBe(true));
  expect(owner.flat).toBeUndefined();
  expect(build).toHaveBeenCalledTimes(2);
  expect(requestAdapter).toHaveBeenCalledOnce();
  owner.gpu.close();
});

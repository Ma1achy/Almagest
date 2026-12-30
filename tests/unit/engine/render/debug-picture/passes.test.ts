import { valueOf } from '../../../names/value';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatHost, FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import { SCREEN } from '../../../../../src/engine/render/debug-picture/scene';
import { FrameLight } from '../../../../../src/engine/render/debug-picture/light';
import { surfacePass } from '../../../../../src/engine/render/debug-picture/surface/pass.gpu';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { GLYPHS } from '../../../../../src/engine/render/glyphs/dots';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { simulated } from '../../../session/device';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('meters each surface pass from its own incident light', () => {
  const light = new FrameLight(), view = new FlatView(), vertices = {} as GPUBuffer;
  const pass = surfacePass(light, vertices, () => {}, () => {}, view);
  expect(pass.exposure).toBe(light.exposure);
  expect(pass.vertices).toBe(vertices);
  expect(pass.view).toBe(view);
  expect(pass.meter).toBeTypeOf('function');
  pass.meter!(20);
  expect(pass.exposure).toBe(light.gain * Math.PI / 20);
  pass.meter!(0);
  expect(pass.exposure).toBe(light.gain * Math.PI / 20);
  expect(surfacePass(light, vertices, () => {}, () => {}, view).exposure).toBe(light.exposure);
});

it('keeps colour and depth across twelve catalogue passes and sums only the measured intervals', async () => {
  const { device, canvas, encoder, draw, write, submit, buffers } = simulated(true);
  const passes: { colour: GPULoadOp; depth?: GPULoadOp; store?: GPUStoreOp; start?: number; end?: number; draws: number[] }[] = [];
  const begin = encoder.beginRenderPass;
  Object.assign(encoder, { beginRenderPass(descriptor: GPURenderPassDescriptor) {
    const { colorAttachments, depthStencilAttachment, timestampWrites } = descriptor;
    const draws: number[] = [];
    passes.push({ colour: [...colorAttachments][0]!.loadOp, depth: depthStencilAttachment?.depthLoadOp,
      store: depthStencilAttachment?.depthStoreOp, start: timestampWrites?.beginningOfPassWriteIndex,
      end: timestampWrites?.endOfPassWriteIndex, draws });
    draw.mockImplementation((vertices, instances) => draws.push(instances ?? vertices));
    return begin();
  } });
  const stamps = BigUint64Array.from({ length: 24 }, (_, i) => BigInt(10 * Math.floor(i / 2) + i % 2) * 1000000n);
  const make = buffers.getMockImplementation()!;
  buffers.mockImplementation(desc => {
    const buffer = make(desc);
    if (desc.label === 'Flat readback') buffer.getMappedRange = () => stamps.buffer;
    return buffer;
  });
  const host = valueOf(await FlatHost.create(device, canvas));
  const scene = new FlatScene(GLYPHS), frames = flightFrames(1), camera = defaultCamera();
  const frame = scene.space(frames.scene);
  scene.triangle(frame, [0,0,0], [1,0,0], [1,1,0], 0xffffffff);
  scene.line(frame, [0,0,0], [1,0,0], 0xffffffff);
  scene.mark(frame, 1, 1, 0, 0xffffffff, 2);
  scene.text(SCREEN, [0,0,0], 'Late', 0xffffffff);
  const chunk = new Uint32Array(65536 * scene.marks.stride);
  for (let i = 0; i < 6_000_000; i += 65536) host.webMarks.add(chunk, scene.marks.stride);
  host.webMarks.count = 6_000_000;
  host.draw(scene, camera, frames);
  await host.time!.pending;
  expect(host.time!.ms).toBe(12);
  expect(passes).toHaveLength(12);
  expect(submit).toHaveBeenCalledOnce();
  expect(passes[0]!.draws.splice(0, 2)).toEqual([3, 2]);
  expect(passes.at(-1)!.draws.splice(-2)).toEqual([1, 4]);
  for (const [i, pass] of passes.entries()) {
    expect(pass.draws.reduce((a, n) => a + n, 0)).toBe(500_000);
    expect(pass).toMatchObject({ colour: i ? 'load' : 'clear', depth: i ? 'load' : 'clear',
      store: i === 11 ? 'discard' : 'store', start: i * 2, end: i * 2 + 1 });
  }
  expect(encoder.resolveQuerySet.mock.calls[0]!.slice(1,3)).toEqual([0,24]);
  expect(encoder.copyBufferToBuffer.mock.calls[0]![4]).toBe(stamps.byteLength);
  passes.length = 0;
  write.mockClear();
  host.webMarks.count = 500_001;
  host.draw(scene, camera, frames);
  await host.time!.pending;
  expect(passes).toHaveLength(2);
  expect(passes[1]!.draws).toEqual([1, 1, 4]);
  expect(host.time!.ms).toBe(2);
  expect(write).not.toHaveBeenCalled();
  passes.length = 0;
  host.webMarks.count = 500_000;
  host.draw(scene, camera, frames);
  await host.time!.pending;
  expect(passes).toHaveLength(1);
  expect(passes[0]).toMatchObject({ colour: 'clear', depth: 'clear', store: 'discard' });
  expect(host.time!.ms).toBe(1);
  host.destroy();
});

it('splits across worker deliveries and preserves every mark in order without timestamps', async () => {
  const { device, canvas, encoder, draw, write } = simulated();
  const host = valueOf(await FlatHost.create(device, canvas)), scene = new FlatScene();
  const stride = scene.marks.stride;
  const rows = new Uint32Array(500_002 * stride);
  rows[499_999 * stride] = 41;
  rows[500_000 * stride] = 42;
  host.webMarks.add(rows.subarray(0, 499_999 * stride), stride);
  host.webMarks.add(rows.subarray(499_999 * stride), stride);
  expect(write.mock.calls.map(call => call[2][0])).toEqual([0, 41, 42]);
  host.webMarks.count = 500_002;
  host.draw(scene, defaultCamera(), flightFrames(1));
  expect(draw.mock.calls).toEqual([[4, 499_999], [4, 1], [4, 2]]);
  expect(encoder.beginRenderPass).toHaveBeenCalledTimes(2);
  expect(encoder.resolveQuerySet).not.toHaveBeenCalled();
  host.destroy();
});

it('refuses a missing canvas and keeps the previous picture when the rows exceed device limits', async () => {
  const { workerFaults } = await import('../../../../../src/core/workers/spawn');
  const { device, canvas, write } = simulated();
  const missing = { ...canvas, getContext: () => null };
  expect(await FlatHost.create(device, missing)).toMatchObject({ ok: false, error: { kind: 'canvas' } });
  const host = valueOf(await FlatHost.create(device, canvas));
  const scene = new FlatScene(), frames = flightFrames(1), camera = defaultCamera();
  scene.space(frames.scene);
  const frame = { scene, frames, camera, force: true };
  const limit = device.limits.maxStorageBufferBindingSize;
  Object.assign(device.limits, { maxStorageBufferBindingSize: 1 });
  write.mockClear();
  expect(host.prepare(frame)).toBe(false);
  expect(write).not.toHaveBeenCalled();
  expect(workerFaults.some(text => text.includes('to fit this device'))).toBe(true);
  Object.assign(device.limits, { maxStorageBufferBindingSize: limit });
  expect(host.prepare(frame)).toBe(true);
  host.destroy();
});

it('draws equal-sized catalogue replacements in a still view', async () => {
  const { device, canvas, submit } = simulated();
  const host = valueOf(await FlatHost.create(device, canvas));
  const scene = new FlatScene(), frames = flightFrames(1), camera = defaultCamera();
  scene.space(frames.scene);
  const { stride } = scene.marks;
  const words = new Uint32Array(2 * stride);
  host.webMarks.update({ spans: Uint32Array.of(1, 1, 2, 1), words, drawn: Uint32Array.of(1) }, stride);
  expect(host.draw(scene, camera, frames)).toBe(true);
  expect(host.draw(scene, camera, frames)).toBe(false);

  host.webMarks.update({ drawn: Uint32Array.of(2) }, stride);
  expect(host.draw(scene, camera, frames)).toBe(true);
  expect(submit).toHaveBeenCalledTimes(2);

  host.webMarks.update({ spans: Uint32Array.of(2, 1), words: new Uint32Array(stride), drawn: Uint32Array.of(2) }, stride);
  expect(host.draw(scene, camera, frames)).toBe(true);
  expect(submit).toHaveBeenCalledTimes(3);
  host.destroy();
});

it.each([false, true])('reports the marks drawn by each replay pass (selected slices: %s)', async selected => {
  const { device, canvas, draw } = simulated();
  const host = valueOf(await FlatHost.create(device, canvas)), scene = new FlatScene();
  const stride = scene.marks.stride, words = new Uint32Array(500_001 * stride);
  if (selected) {
    const split = 499_999 * stride;
    host.webMarks.update({ spans: Uint32Array.of(1, 499_999), words: words.subarray(0, split), drawn: Uint32Array.of(1) }, stride);
    host.webMarks.update({ spans: Uint32Array.of(2, 2), words: words.subarray(split), drawn: Uint32Array.of(1, 2) }, stride);
  } else {
    host.webMarks.add(words, stride);
    host.webMarks.count = 500_001;
  }
  host.draw(scene, defaultCamera(), flightFrames(1));
  draw.mockClear();

  expect(host.replay(scene, {} as GPUTextureView, {} as GPUTextureView)).toEqual([
    { name: 'Catalogue marks 0', rows: 500_000 },
    { name: 'Catalogue marks 1', rows: 1 },
  ]);
  expect(draw.mock.calls.map(([, count]) => count)).toEqual(selected ? [499_999, 1, 1] : [500_000, 1]);
  host.destroy();
});

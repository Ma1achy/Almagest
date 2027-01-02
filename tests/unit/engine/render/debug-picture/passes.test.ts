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
  const { stride } = scene.marks;
  const first = 500_000, following = 1, rest = 6_000_000 - first - following;
  host.webMarks.receive({ spans: Uint32Array.of(1, first, 2, following, 3, rest),
    words: new Uint32Array(6_000_000 * stride), drawn: Uint32Array.of(1, 2, 3) }, stride);
  host.webMarks.uploadReceived();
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
  host.webMarks.update({ drawn: Uint32Array.of(1, 2) }, stride);
  host.draw(scene, camera, frames);
  await host.time!.pending;
  expect(passes).toHaveLength(2);
  expect(passes[1]!.draws).toEqual([1, 1, 4]);
  expect(host.time!.ms).toBe(2);
  expect(write).not.toHaveBeenCalled();
  passes.length = 0;
  host.webMarks.update({ drawn: Uint32Array.of(1) }, stride);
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
  host.webMarks.update({ spans: Uint32Array.of(1, 499_999), words: rows.subarray(0, 499_999 * stride), drawn: Uint32Array.of(1) }, stride);
  host.webMarks.update({ spans: Uint32Array.of(2, 3), words: rows.subarray(499_999 * stride), drawn: Uint32Array.of(1, 2) }, stride);
  expect(write.mock.calls.map(call => call[2][0])).toEqual([0, 41]);
  expect(write.mock.calls[1]![2][stride]).toBe(42);
  host.draw(scene, defaultCamera(), flightFrames(1));
  expect(draw.mock.calls).toEqual([[4, 499_999], [4, 1], [4, 2, 0, 1]]);
  expect(encoder.beginRenderPass).toHaveBeenCalledTimes(2);
  expect(encoder.resolveQuerySet).not.toHaveBeenCalled();
  host.destroy();
});

it('draws two catalogue passes from one uploaded cell that fits a device binding', async () => {
  const { device, canvas, draw, write } = simulated();
  const host = valueOf(await FlatHost.create(device, canvas)), scene = new FlatScene();
  const count = 500_001, { stride } = scene.marks;
  write.mockClear();
  host.webMarks.receive({ spans: Uint32Array.of(1, count), words: new Uint32Array(count * stride), drawn: Uint32Array.of(1) }, stride);
  host.webMarks.uploadReceived();
  expect(write).toHaveBeenCalledOnce();
  host.draw(scene, defaultCamera(), flightFrames(1));
  expect(draw.mock.calls).toEqual([[4, 500_000], [4, 1, 0, 500_000]]);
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

it.each([false, true])('reports the marks drawn by each replay pass (two deliveries: %s)', async deliveredTwice => {
  const { device, canvas, draw } = simulated();
  const host = valueOf(await FlatHost.create(device, canvas)), scene = new FlatScene();
  const stride = scene.marks.stride, words = new Uint32Array(500_001 * stride);
  if (deliveredTwice) {
    const split = 499_999 * stride;
    host.webMarks.update({ spans: Uint32Array.of(1, 499_999), words: words.subarray(0, split), drawn: Uint32Array.of(1) }, stride);
    host.webMarks.update({ spans: Uint32Array.of(2, 2), words: words.subarray(split), drawn: Uint32Array.of(1, 2) }, stride);
  } else {
    host.webMarks.update({ spans: Uint32Array.of(1, 500_001), words, drawn: Uint32Array.of(1) }, stride);
  }
  host.draw(scene, defaultCamera(), flightFrames(1));
  draw.mockClear();

  expect(host.replay(scene, {} as GPUTextureView, {} as GPUTextureView)).toEqual([
    { name: 'Catalogue marks 0', rows: 500_000 },
    { name: 'Catalogue marks 1', rows: 1 },
  ]);
  expect(draw.mock.calls.map(([, count]) => count)).toEqual(deliveredTwice ? [499_999, 1, 1] : [500_000, 1]);
  host.destroy();
});

it('binds the new view table to unchanged rows when more frames come into view', async () => {
  const { device, canvas, buffers } = simulated();
  const host = valueOf(await FlatHost.create(device, canvas)), scene = new FlatScene();
  const frames = flightFrames(1), camera = defaultCamera();
  scene.space(frames.scene);
  scene.line(0, [0, 0, 0], [1, 0, 0], 0xffffffff);
  const groups = vi.spyOn(device, 'createBindGroup');
  expect(host.draw(scene, camera, frames)).toBe(true);
  const first = scene.spaces[0]!;
  while (scene.spaces.length * 96 <= 4096) scene.spaces.push(first);
  groups.mockClear();
  expect(host.draw(scene, camera, frames)).toBe(true);
  const views = buffers.mock.calls.flatMap(([desc], i) => desc.label === 'Flat view' ? [buffers.mock.results[i]!.value] : []);
  expect(views).toHaveLength(2);
  const bound = groups.mock.calls.flatMap(([desc]) => [...desc.entries].map(entry => entry.resource));
  expect(bound).toContainEqual({ buffer: views[1] });
  expect(bound).not.toContainEqual({ buffer: views[0] });
  host.destroy();
});

it('charges both row buffers to the host while a direct draw waits for the larger table', async () => {
  const { device, canvas } = simulated();
  const host = valueOf(await FlatHost.create(device, canvas)), scene = new FlatScene();
  const frames = flightFrames(1), camera = defaultCamera(), step = 4 << 20;
  scene.space(frames.scene);
  const count = 2 * step / (4 * scene.lines.stride);
  scene.lines.upTo(count);
  expect(host.draw(scene, camera, frames)).toBe(true);
  const first = host.bytes;
  scene.lines.upTo(count + 2);
  scene.lines.dirty(count * scene.lines.stride, (count + 2) * scene.lines.stride);
  expect(host.draw(scene, camera, frames)).toBe(false);
  expect(host.bytes).toBe(first + 3 * step);
  expect(host.draw(scene, camera, frames)).toBe(true);
  expect(host.bytes).toBe(first + step);
  host.destroy();
});

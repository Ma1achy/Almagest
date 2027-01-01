import { afterEach, expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatHost, FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { LIGHT_COMPUTE_PIPELINES } from '../../../../../src/engine/render/picture/screen.gpu';
import { FrameFill, MOST_SENDINGS, TileBatch } from '../../../../../src/engine/render/picture/work-bounds';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';
import { retire } from '../../../../../src/engine/render/gpu/memory/retired.gpu';
import { STRICT_BUFFER_USAGE, strictGpuDevice } from './strict-device';

const OPENS_MS = 60_000, SIDE = 512, BATCH_TILES = 4, BATCH_MS = 5;

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('gives the chip the share of a turn of the display while things move, and more once eye and scene have stood for half a second', () => {
  const fill = new FrameFill();
  let nowMs = 0;
  const frames = (count: number, gapMs: number, stirred = false) => { for (let i = 0; i < count; i++) fill.frame(nowMs += gapMs, stirred); return fill.roomMs(nowMs); };
  expect(frames(10, 1000 / 60, true)).toBeCloseTo(12, 0);
  expect(frames(20, 1000 / 60)).toBeLessThan(13);
  expect(frames(20, 1000 / 60)).toBe(30);
  expect(frames(1, 1000 / 60, true)).toBeLessThan(13);
  expect(frames(61, 1000 / 120, true)).toBeCloseTo(6, 0);
  expect(frames(61, 200, true)).toBeCloseTo(12, 0);
});

it('sends a standing eye several batches a frame, each a submission of its own, and one batch in the frame after an input', async () => {
  const sim = strictGpuDevice({ timestamps: true }), host = valueOf(await FlatHost.create(sim.device, sim.canvas)), frames = flightFrames(1), scene = new FlatScene(), submit = vi.spyOn(sim.device.queue, 'submit');
  scene.space(frames.scene);
  const camera = { ...defaultCamera(SIDE, SIDE), mode: 'fly' as const }, reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, scene);
  host.lightMode = 'light';
  let nowMs = performance.now();
  const show = (turn = 0) => {
    nowMs += 16;
    submit.mockClear();
    sim.dispatches.length = 0;
    const frame = { scene, camera: { ...camera, flyQuat: [0, Math.sin(turn / 2), 0, Math.cos(turn / 2)] as [number, number, number, number] }, frames, reading, force: false };
    if (host.prepare(frame)) host.draw(frame);
    return { submissions: submit.mock.calls.length, batches: sim.dispatches.filter(({ label }) => label === 'Compose light tiles').length };
  };
  show();
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES), OPENS_MS);
  await vi.waitFor(() => expect(host.instrument).toBeDefined(), OPENS_MS);
  await new Promise(resolve => setTimeout(resolve, 0));
  vi.stubGlobal('performance', { now: () => nowMs });
  const { next } = TileBatch.prototype;
  vi.spyOn(TileBatch.prototype, 'next').mockImplementation(function (this: TileBatch, first, count, ...rest) { return next.call(this, first, Math.min(count, BATCH_TILES), ...rest); });
  vi.spyOn(TileBatch.prototype, 'timed', 'get').mockReturnValue(true);
  vi.spyOn(TileBatch.prototype, 'expectedMs').mockImplementation(sent => sent.length * BATCH_MS);
  const seen: { submissions: number; batches: number }[] = [];
  for (let i = 0; i < 60; i++) { seen.push(show(.05)); await new Promise(resolve => setTimeout(resolve, 0)); }
  expect(Math.max(...seen.slice(0, 25).map(({ submissions }) => submissions))).toBe(2);
  expect(Math.max(...seen.map(({ submissions }) => submissions))).toBe(MOST_SENDINGS);
  for (const { submissions, batches } of seen) expect(batches).toBeLessThanOrEqual(submissions);
  expect(show(.1).submissions).toBe(1);
  host.destroy();
});

it('keeps the picture that stood before until the frame that copied it is sent, while the window changes its size', async () => {
  const sim = strictGpuDevice({ timestamps: true }), host = valueOf(await FlatHost.create(sim.device, sim.canvas)), frames = flightFrames(1), scene = new FlatScene();
  scene.space(frames.scene);
  host.lightMode = 'light';
  const told = new Set<string>();
  let nowMs = performance.now(), copied = 0;
  const show = async (side: number) => {
    nowMs += 300;
    const camera = { ...defaultCamera(side, side), mode: 'fly' as const }, reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, scene);
    const frame = { scene, camera, frames, reading, force: false };
    if (host.prepare(frame)) host.draw(frame);
    for (const text of reading.faults) told.add(text);
    await new Promise(resolve => setTimeout(resolve, 0));
  };
  await show(SIDE);
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES), OPENS_MS);
  await vi.waitFor(() => expect(host.instrument).toBeDefined(), OPENS_MS);
  await new Promise(resolve => setTimeout(resolve, 0));
  vi.stubGlobal('performance', { now: () => nowMs });
  const encoder = sim.device.createCommandEncoder(), copy = vi.mocked(encoder.copyBufferToBuffer);
  for (const side of [SIDE, 2 * SIDE, SIDE, 3 * SIDE]) for (let i = 0; i < 40; i++) {
    copy.mockClear();
    await show(side);
    copied += copy.mock.calls.filter(([, , to]) => (to as GPUBuffer).label === 'Light screen before').length;
  }
  expect(copied).toBeGreaterThan(0);
  expect([...told]).toEqual([]);
  const old = sim.device.createBuffer({ label: 'replaced by another', size: 16, usage: STRICT_BUFFER_USAGE.STORAGE }), gone = vi.spyOn(old, 'destroy');
  retire(sim.device, old);
  expect(gone).not.toHaveBeenCalled();
  await show(2 * SIDE);
  expect(gone).toHaveBeenCalledOnce();
  host.destroy();
});

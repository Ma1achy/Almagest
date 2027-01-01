import { afterEach, expect, it, vi } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatHost, FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import type { FlatFrame, Host } from '../../../../../src/engine/render/frame/hosts';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { createSurfaceHitGrid, writeSurfaceHit } from '../../../../../src/engine/render/picture/contract';
import { keyStep, LIGHT_COMPUTE_PIPELINES } from '../../../../../src/engine/render/picture/screen.gpu';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';
import { strictGpuDevice, type StrictBuffer } from './strict-device';

// source: OURS, the programs of the picture are loaded and opened in the background, a second or more beside other tests
const OPENS_MS = 60_000;

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const SIDE = 32, CPU_M = 77, GPU_M = 5;

async function open(also: Partial<Host<FlatFrame>>, cpuHits = true) {
  const sim = strictGpuDevice(), host = valueOf(await FlatHost.create(sim.device, sim.canvas)), frames = flightFrames(1), scene = new FlatScene();
  scene.space(frames.scene);
  const camera = { ...defaultCamera(SIDE, SIDE), mode: 'fly' as const };
  const reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, scene);
  const idle = { needs: ['scene'] as const, bytes: 0, chipMs: null, prepare: () => false, draw: () => false, destroy() {} };
  if (cpuHits) {
    const hits = createSurfaceHitGrid(SIDE, SIDE);
    writeSurfaceHit(hits, 0, 0, { distanceM: CPU_M, normal: [0, 0, 1], emittedWm2Sr: [1, 1, 1], reflectedWm2Sr: [0, 0, 0], transmission: [0, 0, 0], emitterId: 1 });
    host.picture.add({ ...idle, name: 'surface', giveLight(_, picture) { picture.surfaceHits = hits; return succeeded(undefined); } });
  }
  const writer: { -readonly [K in keyof Host<FlatFrame>]: Host<FlatFrame>[K] } = { ...idle, name: 'volume', ...also };
  host.picture.add(writer);
  host.lightMode = 'light';
  const frameAt = (turn: number) => ({ scene, camera: { ...camera, flyQuat: [0, Math.sin(turn / 2), 0, Math.cos(turn / 2)] as [number, number, number, number] }, frames, reading, force: false });
  host.prepare(frameAt(0));
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES), OPENS_MS);
  await vi.waitFor(() => expect(host.instrument).toBeDefined(), OPENS_MS);
  await new Promise(resolve => setTimeout(resolve, 0));
  const show = (turn: number) => {
    sim.dispatches.length = 0;
    if (host.prepare(frameAt(turn))) host.draw(frameAt(turn));
    return sim.dispatches.some(({ label }) => label === 'Compose light tiles');
  };
  return { host, writer, show, labels: () => sim.dispatches.map(({ label }) => label) };
}

it('gives back the processor\'s hits before the chip\'s writers run, and once the last of them has left', async () => {
  const before: number[] = [];
  let kept: Float32Array | undefined;
  const { host, writer, show } = await open({ prepare: () => true, encodeSurfaceHits(_, { target }) {
    kept = new Float32Array((target.buffer as unknown as StrictBuffer).data);
    before.push(kept[0]!);
    kept[0] = GPU_M;
    target.markWritten();
    return succeeded(undefined);
  } });
  for (const turn of [0, 0.1, 0.2]) show(turn);
  expect(before.length).toBeGreaterThanOrEqual(3);
  expect(new Set(before)).toEqual(new Set([CPU_M]));
  expect(kept![0]).toBe(GPU_M);
  writer.encodeSurfaceHits = undefined;
  show(0.3);
  expect(kept![0]).toBe(CPU_M);
  host.destroy();
});

it('draws a settled picture again when things arrive before a camera that stands still', async () => {
  const { host, writer, show } = await open({ surfaceRevision: 'none' });
  for (let i = 0; i < 40 && (host.lightWaiting || i < 2); i++) show(0);
  expect(host.lightStats!.lightSettled).toBe(1);
  expect(show(0)).toBe(false);
  writer.surfaceRevision = 'one more';
  expect(show(0)).toBe(true);
  host.destroy();
});

it('shows a thing that comes or leaves in the very next frame, also while the picture waits for the next whole sweep', async () => {
  const { host, writer, show, labels } = await open({ prepare: () => true, surfaceRevision: 'none', encodeSurfaceHits: (_, { target }) => { target.markWritten(); return succeeded(undefined); } });
  let nowMs = performance.now();
  vi.stubGlobal('performance', { now: () => nowMs });
  const presents = () => labels().filter(label => ['Show new hits', 'Resolve light radiance', 'Develop light screen'].includes(label));
  for (let i = 0; i < 2000 && (host.lightWaiting || i < 2); i++) { nowMs += 16; show(0); }
  expect(host.lightStats!.lightSettled).toBe(1);
  writer.surfaceRevision = 'comes';
  show(0);
  expect(presents()).toEqual(['Show new hits', 'Resolve light radiance', 'Develop light screen']);
  for (const turn of ['comes nearer', 'leaves']) {
    nowMs += 16;
    writer.surfaceRevision = turn;
    show(0);
    expect(presents(), turn).toEqual(['Show new hits', 'Develop light screen']);
  }
  nowMs += 16;
  writer.surfaceRevision = 'seen by an eye that turns';
  show(0.1);
  expect(presents()).toEqual(['Resolve light radiance', 'Develop light screen']);
  host.destroy();
});

it('asks again for the rays that ended on what has left also where solids are laid anew under the same key', async () => {
  let whole = false;
  const { host, writer, show, labels } = await open({ prepare: () => true, surfaceRevision: 'one', encodeSurfaceHits: (_, { target }) => { target.markWritten(); return succeeded(whole ? undefined : ['a form that is on its way']); } });
  for (let i = 0; i < 2000 && (!host.lightStats?.lightSettled || i < 2); i++) show(0);
  expect(host.lightStats!.lightSettled).toBe(1);
  writer.surfaceRevision = 'two';
  show(0);
  show(0);
  expect(labels()).toContain('Renew light radiance');
  whole = true;
  show(0);
  expect(labels()).toContain('Renew light radiance');
  show(0);
  expect(labels()).not.toContain('Renew light radiance');
  host.destroy();
});

it('tells the least step of an eye from an eye that stands', () => {
  expect(keyStep('960/600/1/0.5/lock', '960/600/1/0.5/lock')).toBe(0);
  expect(keyStep('960/600/1/0.5/lock', '960/600/1/0.5000000000001/lock')).toBeCloseTo(2e-13, 14);
  expect(keyStep('960/600/1/0.5/lock', '960/600/1/0.5/free')).toBe(1);
  expect(keyStep('', '960/600')).toBe(1);
});

it('keeps stirring after live rays settle until all pixel looks finish', async () => {
  const { host, show } = await open({
    prepare: () => true,
    encodeSurfaceHits(_, { target }) {
      target.markWritten();
      return succeeded(undefined);
    },
  }, false);
  let woke = 1;
  host.onPicture = () => { woke++; };
  host.onStir = () => { woke++; };
  for (let frames = 0; woke > 0 && frames < 200; frames++) {
    woke = 0;
    show(0);
  }
  expect(host.lightStats!.lightSettled).toBe(1);
  expect(host.lightStats!.lightLooks).toBe(32);
  expect(host.lightWaiting).toBe(false);
  host.destroy();
});

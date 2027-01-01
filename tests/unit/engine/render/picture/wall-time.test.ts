import { afterEach, expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatHost, FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { LIGHT_COMPUTE_PIPELINES } from '../../../../../src/engine/render/picture/screen.gpu';
import { lightPictureStatus } from '../../../../../src/engine/render/picture/verb';
import { WallTime } from '../../../../../src/engine/render/picture/wall-time.gpu';
import { BATCH_LATE_MS, TileBatch } from '../../../../../src/engine/render/picture/work-bounds';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';
import { strictGpuDevice } from './strict-device';

const OPENS_MS = 60_000, SIDE = 512;
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/** A queue whose works end when the test says so. */
function paced() {
  let nowMs = 0;
  const waits: ((ok: boolean) => void)[] = [];
  vi.stubGlobal('performance', { now: () => nowMs });
  const time = new WallTime({ onSubmittedWorkDone: () => new Promise((done, lost) => { waits.push(ok => { if (ok) done(undefined); else lost(new Error('lost')); }); }) });
  return { time, at: (ms: number) => { nowMs = ms; }, async ends(ms: number, ok = true) { nowMs = ms; waits.shift()!(ok); for (let i = 0; i < 8; i++) await Promise.resolve(); } };
}

it('counts a batch from the end of the work before it', async () => {
  const { time, at, ends } = paced(), from = time.mark();
  at(1);
  const told = time.between(from, time.mark());
  await ends(12);
  await ends(40);
  expect(await told).toBe(28);
});

it('never tells less than the work may have taken: two ends told together, and an end that waited for our own frame', async () => {
  const { time, at, ends } = paced(), from = time.mark();
  at(1);
  const together = time.between(from, time.mark());
  await ends(90);
  await ends(90);
  expect(await together).toBe(89);
  at(100);
  const next = time.mark();
  at(101);
  const held = time.between(next, time.mark());
  time.worked(110, 130);
  await ends(131);
  await ends(150);
  expect(await held).toBe(40);
});

it('never tells less than half where the end of the work before it is told late, and no more where both ends come in time', async () => {
  const { time, at, ends } = paced(), from = time.mark();
  at(1);
  const late = time.between(from, time.mark());
  await ends(46);
  await ends(49);
  expect(await late).toBe(24);
  at(100);
  const before = time.mark();
  at(101);
  const marks = [1, 2, 3].map(() => time.mark()), each = [before, ...marks].slice(0, 3).map((one, i) => time.between(one, marks[i]!));
  for (const ms of [102, 112, 122, 132]) await ends(ms);
  expect(await Promise.all(each)).toEqual([10, 10, 10]);
});

it('counts a batch that ended at once as a few milliseconds, tells nothing of a lost device, and frees its place', async () => {
  const { time, ends } = paced(), most = time.free, quick = time.between(time.mark(), time.mark());
  await ends(1);
  await ends(2);
  expect(await quick).toBe(4);
  const lost = time.between(time.mark(), time.mark());
  expect(time.free).toBe(most - 1);
  await ends(3);
  await ends(4, false);
  expect(await lost).toBeUndefined();
  expect(time.free).toBe(most);
});

it('starts small, at most doubles by what it has seen, and falls at once when a ray grows dear', () => {
  const batch = new TileBatch(true, false, true), TILES = 4096, PER_TILE = 64;
  batch.open('one', true);
  batch.comes({ fineness: 3, tiles: TILES, stands: true });
  let msPerRay = 1e-4, most = 0, first = 0;
  const send = () => {
    const sent = batch.next(first, TILES - first, PER_TILE, 1e9), ms = Math.max(4, sent.rays * msPerRay);
    first = (first + sent.count) % TILES;
    batch.told(sent, [ms]);
    return { rays: sent.rays, ms };
  };
  const opening = send();
  expect(opening.rays).toBe(PER_TILE);
  most = opening.rays;
  for (let i = 0; i < 60; i++) {
    const { rays, ms } = send();
    expect(rays).toBeLessThanOrEqual(2.1 * most);
    expect(ms).toBeLessThanOrEqual(BATCH_LATE_MS);
    most = Math.max(most, rays);
  }
  expect(most).toBeGreaterThan(20 * PER_TILE);
  msPerRay *= 4;
  send();
  expect(send().ms).toBeLessThanOrEqual(BATCH_LATE_MS);
});

it('times the batches of a device without clocks by the wall, each a submission of its own, and says so', async () => {
  const sim = strictGpuDevice();
  Object.defineProperty(sim.device, 'adapterInfo', { value: { architecture: 'metal-3' } });
  const host = valueOf(await FlatHost.create(sim.device, sim.canvas)), frames = flightFrames(1), scene = new FlatScene(), submit = vi.spyOn(sim.device.queue, 'submit'), room = vi.spyOn(TileBatch.prototype, 'told');
  scene.space(frames.scene);
  const camera = { ...defaultCamera(SIDE, SIDE), mode: 'fly' as const }, reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, scene);
  host.lightMode = 'light';
  const show = async () => {
    submit.mockClear();
    sim.dispatches.length = 0;
    if (host.prepare({ scene, camera, frames, reading, force: false })) host.draw({ scene, camera, frames, reading, force: false });
    await new Promise(resolve => setTimeout(resolve, 0));
    return { submissions: submit.mock.calls.length, rays: sim.dispatches.some(({ label }) => label === 'Compose light tiles') };
  };
  await show();
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES), OPENS_MS);
  await vi.waitFor(() => expect(host.instrument).toBeDefined(), OPENS_MS);
  await new Promise(resolve => setTimeout(resolve, 0));
  const seen = [await show(), await show(), await show()].filter(({ rays }) => rays);
  expect(seen.length).toBeGreaterThan(0);
  for (const { submissions } of seen) expect(submissions).toBeGreaterThanOrEqual(3);
  expect(room).toHaveBeenCalled();
  expect(host.lightStats!.lightRayMs).toBeGreaterThan(0);
  const said = lightPictureStatus({ args: ['status'], live: { numbers: () => host.lightStats! } });
  expect(said.ok && said.value).toMatchObject({ rayMsBy: 'the wall', stood: { says: expect.stringContaining('by the wall') } });
  host.destroy();
});

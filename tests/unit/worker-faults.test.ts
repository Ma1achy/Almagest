// A failure off the page's thread: the work comes back, is tried again a few times, and the reason is kept.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { answering, heard, spawn, workerFaults } from '../../src/core/spawn';
import { defaultCamera } from '../../src/core/camera';
import { STORE } from '../../src/photometric/body/land/cube';
import type { Page } from '../../src/photometric/body/land/page';
import { LandStore } from '../../src/photometric/body/land/store';
import type { PageJob } from '../../src/photometric/body/land/worker';
import { systemFrames, twoSuns } from '../../src/photometric/body/scene';
import { DustVolume } from '../../src/photometric/dust-volume';
import { MILKY_WAY_KPC_PER_UNIT } from '../../src/photometric/milky-way';
import { PN_FLOATS } from '../../src/photometric/physics/planetary/population';
import { flightFrames } from '../../src/photometric/scene/frames';
import { VtPn } from '../../src/photometric/volume/pn-gpu';
import type { VtTiles } from '../../src/photometric/volume/tiles';
import { place, sphere } from '../body/poses';

beforeEach(() => { workerFaults.splice(0); vi.spyOn(console, 'error').mockImplementation(() => {}); vi.stubGlobal('GPUTextureUsage', { TEXTURE_BINDING: 4, COPY_DST: 2 }); vi.stubGlobal('GPUBufferUsage', { STORAGE: 128, COPY_DST: 8 }); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it('hands every failure of a worker to its owner, with the reason kept', () => {
  const w = {} as Worker, heard: string[] = [], stop = vi.fn();
  expect(spawn('test', () => w, why => heard.push(why))).toBe(w);
  w.onerror!({ type: 'error', message: 'no memory', preventDefault: stop } as never); w.onmessageerror!({ type: 'messageerror', preventDefault: stop } as never); w.onerror!({ type: 'error', preventDefault: stop } as never);
  expect(heard).toEqual(['no memory', 'an answer that cannot be read', 'the script did not start']); expect(stop).toHaveBeenCalledTimes(3);
  expect(workerFaults).toEqual(heard.map(h => `Worker 'test': ${h}`));
});
it('says the failure of work that nobody waits for, once, and nothing of work that was called off', async () => {
  heard(Promise.reject(new Error('no room')), 'The test\'s work failed'); heard(Promise.reject(new Error('no room')), 'The test\'s work failed');
  heard(Promise.reject(new DOMException('Graphics device changed', 'AbortError')), 'Called off'); heard(Promise.resolve(1), 'Fine');
  await Promise.resolve(); await Promise.resolve();
  expect(workerFaults).toHaveLength(1); expect(workerFaults[0]).toContain('The test\'s work failed\nError: no room');
});
it('lets an error after a wait inside a worker out as an error', async () => {
  vi.useFakeTimers();
  answering(async () => { await Promise.resolve(); throw new Error('late'); })({});
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  expect(() => vi.runAllTimers()).toThrow('late');
});

const n = STORE * STORE, plain: Page = { height: new Float32Array(2 * n), share: new Uint8Array(4 * n), state: new Uint8Array(4 * n), cover: new Uint8Array(4 * n), horizon: new Int8Array(0), midM: 0, lowM: -1, highM: 1, steepest: .1, names: [0, 1, 2, 3, 4], rest: new Float32Array(8) };
/** A store at rest over a world, whose makers fail where `fails` says so (`time`: how often this page was asked for before). */
function ground(fails: (job: PageJob, time: number) => boolean) {
  const none = () => {}, card = { createTexture: () => ({ destroy: none }), createBuffer: ({ size }: { size: number }) => ({ size, destroy: none }), createSampler: none, queue: { writeTexture: none, writeBuffer: none } } as never as GPUDevice;
  const scene = twoSuns(), k = MILKY_WAY_KPC_PER_UNIT, W = sphere(scene, 'world'), frames = flightFrames(k, systemFrames(scene)), asked = new Map<string, number>(), due: (() => void)[] = [];
  const store = new LandStore(card, [W], none, { layers: 1, makers: 2, maker: () => ({ stop: none, ask: (job, done, failed) => {
    const key = `${job.face}/${job.level}/${job.i}/${job.j}`, time = asked.get(key) ?? 0; asked.set(key, time + 1);
    due.push(() => fails(job, time) ? failed('made to fail') : done(plain, 1));
  } }) });
  const cam = Object.assign(defaultCamera(640, 400), place(scene, k, [W.position[0] + 2 * W.radiusM, W.position[1], W.position[2]], [-1, 0, 0], [0, 0, 1], 60));
  let frame = 0;
  for (; frame < 4000 && (frame < 5 || !store.ready); frame++) { for (const f of due.splice(0)) f(); store.update(scene, cam, frames, frame ? 1 / 60 : Infinity); }
  return { store, asked, frame };
}
it('asks again for a page of ground that failed, and gets it', () => {
  const { store, asked } = ground((_, time) => time === 0);
  expect(store.ready).toBe(true); expect(store.row('world')).toBe(0); expect(new Set(asked.values())).toEqual(new Set([2])); expect(workerFaults).toEqual([]);
});
it('gives a page up after three times: the coarser one stands, nothing on it is asked for, and all the rest is made', () => {
  const bad = (job: PageJob) => job.face === 0 && job.level === 1 && job.i === 1 && job.j === 1, whole = ground(() => false), { store, asked, frame } = ground(bad);
  expect(frame).toBeLessThan(4000); expect(store.ready).toBe(true);
  expect(asked.get('0/1/1/1')).toBe(3); expect(store.table.find({ ball: 0, face: 0, level: 1, i: 1, j: 1 })).toBe(-1); expect(store.table.find({ ball: 0, face: 0, level: 0, i: 0, j: 0 })).toBeGreaterThanOrEqual(0);
  const under = (key: string) => { const [f, l, i, j] = key.split('/').map(Number) as [number, number, number, number]; return f === 0 && l >= 1 && i >> l - 1 === 1 && j >> l - 1 === 1; };
  const rest = [...whole.asked.keys()].filter(x => !under(x)); expect(rest.length).toBeGreaterThan(20); for (const x of rest) expect(asked.has(x)).toBe(true);
  expect(workerFaults).toEqual([expect.stringContaining('0/0/1/1/1 failed 3 times')]);
});
it('goes on after every maker has failed as often as it can hold jobs', () => {
  let failures = 0; const { store } = ground((_, time) => time < 2 && failures++ < 8);
  expect(failures).toBeGreaterThan(8); expect(store.ready).toBe(true); expect(store.row('world')).toBe(0);
});
it('a face that cannot be made leaves a plain ball, and nobody waits for it', () => {
  const { store } = ground(job => job.face === 3);
  expect(store.ready).toBe(true); expect(store.row('world')).toBeUndefined(); expect(workerFaults).toEqual([expect.stringContaining('drawn without ground')]);
});

it('asks for the light of the young stars again after a failure, three times at most', async () => {
  let reads = 0; const broken = [new Proxy(new Float32Array(5), { get: (o, k) => { if (k === 'length') { reads++; throw new Error('no light'); } return Reflect.get(o, k, o) as unknown; } })];
  const ready = (DustVolume.prototype as never as { facesReady(): boolean }).facesReady, self = { young: broken, youngStand: [], starCount: 1, mapHalf: 4, starMap: { width: 1024 }, ownBoxes: false, pendingScene: null, armContext: undefined, faces: null, facesAsked: null as unknown, facesFailed: 0, converge: false, gone: false, markInputsChanged() {}, onReady: vi.fn() };
  for (let i = 0; i < 6; i++) { expect(ready.call(self)).toBe(false); await new Promise(r => setTimeout(r, 5)); }
  expect(self.facesFailed).toBe(3); expect(reads).toBeGreaterThan(0); expect(self.onReady).toHaveBeenCalledTimes(2); expect(workerFaults).toEqual([expect.stringContaining('no light')]);
});
it('stops waiting for the map of a nebula whose answer cannot be read, and says so', async () => {
  let worker!: Worker; const jobs: unknown[] = [];
  vi.stubGlobal('Worker', class { constructor() { worker = this as never; } postMessage(j: unknown) { jobs.push(j); } });
  const device = { queue: { writeTexture() {}, writeBuffer() {} } } as unknown as GPUDevice, data = new Float32Array(PN_FLOATS); data.set([0, 0, 0, 0.3, 1, 1, 1, 1]);
  const pn = new VtPn(device, { texture: {}, room() {} } as unknown as VtTiles), eye: [number, number, number] = [0, 0, 0.3 / 1000 / (0.002 * 2.5)];
  pn.setScene([{ count: 1, data, ids: Uint32Array.of(3), pc: 1000, unit: [1, 1, 1] }], 100); pn.choose(null!, [eye]); pn.maps(null!, [eye], 0.002);
  expect(jobs).toHaveLength(1); expect(pn.pending).toBe(1);
  const told = pn.arrived(); worker.onmessageerror!({ type: 'messageerror', preventDefault() {} } as never);
  await told; expect(pn.pending).toBe(0);
  expect(workerFaults).toEqual(["Worker 'planetary nebulae': an answer that cannot be read"]);
});

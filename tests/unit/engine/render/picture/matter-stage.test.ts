import { expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatHost, FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { MatterBuffers, STAGE_BYTES } from '../../../../../src/engine/render/picture/matter-stage.gpu';
import { PointPlaces } from '../../../../../src/engine/render/picture/point-places';
import { LIGHT_COMPUTE_PIPELINES } from '../../../../../src/engine/render/picture/screen.gpu';
import { VolumeStore, type VolumeWrite } from '../../../../../src/engine/render/picture/volume-store';
import type { LuminousSpace } from '../../../../../src/engine/render/volume/scene/radiance';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';
import { strictGpuDevice } from './strict-device';

const ramp = (from: number, length: number) => Float32Array.from({ length }, (_, i) => from + i);
const onto = (chip: Float32Array, writes: readonly VolumeWrite[]) => { for (const { vec4, data } of writes) chip.set(data, 4 * vec4); };

const send = (places: PointPlaces, chip: Float32Array, mostBytes: number) => {
  const aside = new Float32Array(4 * places.asideNeeds + 4);
  let sent = 0;
  while (places.waits) for (const piece of places.stage(mostBytes)) {
    onto(piece.aside ? aside : chip, [piece]);
    sent += piece.data.length;
  }
  return { sent, settle: () => { for (const { from, to, vec4s } of places.settle()) chip.set(aside.subarray(4 * from, 4 * (from + vec4s)), 4 * to); } };
};

it('sends long lists in pieces to free places, and never writes over what is drawn', () => {
  const places = new PointPlaces(16), chip = new Float32Array(1 << 14), stars = {}, web = [ramp(5000, 8), ramp(6000, 800)];
  const list = (id: object, rows: Float32Array) => ({ key: 'stars', id, parts: [rows], grows: true }), far = { key: 'web', id: web, parts: web };
  const [first] = places.arrange([list(stars, ramp(1, 400))], 10)!;
  expect(places.takeMoved()).toEqual([]);
  send(places, chip, 256).settle();
  expect(first).toBeGreaterThanOrEqual(16);
  expect(chip.slice(4 * first!, 4 * first! + 400)).toEqual(ramp(1, 400));

  const [same, webFirst] = places.arrange([list(stars, ramp(1, 480)), far], 10)!;
  expect(same).toBe(first);
  expect(places.takeMoved()).toBeUndefined();
  const more = send(places, chip, 1 << 20);
  expect(more.sent).toBe(80 + 808);
  more.settle();
  expect(chip.slice(4 * first!, 4 * first! + 480)).toEqual(ramp(1, 480));
  expect([...chip.subarray(4 * webFirst!, 4 * webFirst! + 808)]).toEqual([...web[0]!, ...web[1]!]);

  const [other] = places.arrange([list({}, ramp(9000, 480)), far], 10)!;
  expect(other).not.toBe(first);
  send(places, chip, 1 << 20);
  expect(chip.slice(4 * first!, 4 * first! + 480)).toEqual(ramp(1, 480));
});

it('lays the lists out in a new buffer when one has outgrown its place, and moves on the chip what is there already', () => {
  const places = new PointPlaces(16), id = {}, list = (length: number) => ({ key: 'web', id, parts: [ramp(1, length)], edits: { since: 1, turn: length, runs: length > 4000 ? [{ turn: length, first: 1000, count: (length - 4000) / 4 }] : [] } });
  const old = new Float32Array(1 << 15);
  const [first] = places.arrange([list(4000)], 10, 3000)!;
  places.takeMoved();
  send(places, old, 1 << 20).settle();
  const next = new Float32Array(1 << 15), [again] = places.arrange([list(8000)], 40, 3000)!, moved = places.takeMoved()!;
  for (const { from, to, vec4s } of moved) next.set(old.subarray(4 * from, 4 * (from + vec4s)), 4 * to);
  expect(again).toBeGreaterThanOrEqual(40);
  const news = send(places, next, 1 << 20);
  expect(news.sent).toBe(4000);
  news.settle();
  expect(next.slice(4 * again!, 4 * again! + 8000)).toEqual(ramp(1, 8000));
  expect(old.slice(4 * first!, 4 * first! + 4000)).toEqual(ramp(1, 4000));
  expect(places.arrange([list(12_000)], 40, 3000)).toBeUndefined();
});

it('moves a large volume that changed to a free place, and writes a small one where it is', () => {
  const store = new VolumeStore(), large = (revision: number) => ({ key: 'gas', revision, data: ramp(revision, 1 << 17) }), small = (revision: number) => ({ key: 'hands', revision, data: ramp(revision, 64) });
  store.staged = true;
  const place = (revision: number) => {
    store.begin();
    const at = [store.place(large(revision)), store.place(small(revision))];
    store.end();
    return at;
  };
  const [gas, hands] = place(1);
  let pieces = 0;
  while (store.waits) pieces += store.stage(1 << 17).length;
  store.settle();
  expect(pieces).toBeGreaterThan(3);
  expect([...store.writes()]).toHaveLength(0);
  const [moved, stays] = place(2);
  expect(stays).toBe(hands);
  expect(moved).not.toBe(gas);
  expect([...store.writes()].map(({ vec4 }) => vec4)).toEqual([hands]);
  while (store.waits) for (const { vec4, data } of store.stage(1 << 17)) expect(vec4 >= gas! + (1 << 15) || vec4 + data.length / 4 <= gas!).toBe(true);
  store.settle();
  expect(place(3)[0]).toBe(gas);
});

it('makes the next store of volumes when the one in use is three quarters full, and then only copies into it', () => {
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 128, COPY_DST: 8, COPY_SRC: 4 });
  const made: number[] = [], submitted: number[] = [];
  const device = {
    createBuffer: ({ label, size }: GPUBufferDescriptor) => { if (label === 'Volumes') made.push(size >> 20); return { size, destroy() {} }; },
    createCommandEncoder: () => { let bytes = 0; return { copyBufferToBuffer: (...a: number[]) => { bytes += a[4]!; }, finish: () => bytes }; },
    queue: { writeBuffer() {}, submit: (list: number[]) => { submitted.push(...list); } },
  } as unknown as GPUDevice;
  let limit = 512 << 20;
  const buffers = new MatterBuffers(device), points = new PointPlaces(16), store = new VolumeStore(), index = new Uint32Array(4);
  points.arrange([], 10);
  const hold = (...megabytes: number[]) => {
    store.begin();
    megabytes.forEach((mb, i) => store.place({ key: `gas ${i}`, revision: 0, data: new Float32Array(4), room: mb << 16 }));
    store.end();
    buffers.begin(points, store, index, limit);
    buffers.send(points, store, index, Infinity);
    buffers.settle(points, store);
  };
  hold(62);
  expect(made).toEqual([128]);
  hold(62, 40);
  expect(made).toEqual([128, 256]);
  submitted.length = 0;
  hold(62, 40, 60);
  expect(made).toEqual([128, 256]);
  expect(Math.max(...submitted)).toBeLessThanOrEqual(8 << 20);
  expect(submitted.reduce((sum, bytes) => sum + bytes)).toBe(128 << 20);
  limit = 128 << 20;
  store.clear();
  hold(8);
  expect(made.at(-1)).toBe(32);
  vi.unstubAllGlobals();
});

it('sends 400,000 new points of light over many quick frames, a few megabytes in each, or in a slow one or two, and draws the matter before until they are all there', async () => {
  const sim = strictGpuDevice({ stats: { lit: 200, totalSamples: 800, maxSamples: 8, refWm2Sr: 0.4 } }), host = valueOf(await FlatHost.create(sim.device, sim.canvas));
  const frames = flightFrames(1), camera = { ...defaultCamera(320, 240), mode: 'fly' as const }, scene = new FlatScene(), space = scene.spaces[scene.space(frames.scene)]!;
  const reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, new FlatScene());
  const emit = (count: number) => {
    const rows = Float32Array.from({ length: 7 * count }, (_, k) => [300 * Math.cos(k), 300 * Math.sin(k), -2000, 0.1, 1e31, 2e30, 2e30][k % 7]!);
    (space as LuminousSpace).light = { address: 'galaxy-test', watts: [1e36, 1.2e36, 1.1e36], parts: [], regions: { key: `regions-${count}`, count, rows, takenW: [1e32, 2e31, 2e31] } };
  };
  const input = { scene, camera, frames, reading, force: false };
  host.lightMode = 'light';
  emit(100);
  host.prepare(input);
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES), 60_000);
  await vi.waitFor(() => expect(host.instrument).toBeDefined(), 60_000);
  await new Promise(resolve => setTimeout(resolve, 0));
  host.prepare(input);
  host.draw(input);
  const write = vi.spyOn(sim.device.queue, 'writeBuffer'), had = host.lightStats!.lightPrimitiveCount;
  emit(400_000);
  const clock = vi.spyOn(performance, 'now'), quick = 16;
  let most = 0, turns = 0, sum = 0;
  do {
    clock.mockReturnValue(1e6 + quick * turns);
    write.mockClear();
    host.prepare(input);
    host.draw(input);
    const bytes = write.mock.calls.reduce((total, [, , data, , size]) => total + (size ?? (data as ArrayBufferView).byteLength), 0);
    most = Math.max(most, bytes);
    sum += bytes;
    turns++;
  } while (host.lightStats!.lightPrimitiveCount === had && turns < 60);
  expect(sum).toBeGreaterThan(3 * STAGE_BYTES);
  expect(most).toBeLessThan(STAGE_BYTES + (1 << 18));
  expect(turns).toBeGreaterThan(3);
  expect(turns).toBeLessThan(20);
  emit(300_000);
  const now = host.lightStats!.lightPrimitiveCount, slow = 60_000;
  let slowTurns = 0;
  do {
    clock.mockReturnValue(2e6 + slow * slowTurns);
    host.prepare(input);
    host.draw(input);
    slowTurns++;
  } while (host.lightStats!.lightPrimitiveCount === now && slowTurns < 60);
  clock.mockRestore();
  expect(slowTurns).toBeLessThan(4);
}, 60_000);

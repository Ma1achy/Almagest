import { expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatHost, FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { succeeded } from '../../../../../src/core/result';
import { CopyBudget } from '../../../../../src/engine/render/memory/room';
import { MatterBuffers } from '../../../../../src/engine/render/picture/matter-stage.gpu';
import { ROWS_A_FRAME_BYTES } from '../../../../../src/engine/render/debug-picture/rows/places';
import { PointPlaces } from '../../../../../src/engine/render/picture/point-places';
import { LIGHT_COMPUTE_PIPELINES } from '../../../../../src/engine/render/picture/screen.gpu';
import { joinedBlock, VolumeStore, type VolumeBlock, type VolumeWrite } from '../../../../../src/engine/render/picture/volume-store';
import type { LuminousSpace } from '../../../../../src/engine/render/volume/scene/radiance';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';
import { strictGpuDevice, type StrictBuffer } from './strict-device';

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

it('gives a store of volumes that is full the room of what it holds and a step of 64 MB at most, and copies into it in small submissions', () => {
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
    const before = buffers.volumes;
    let sent = false;
    for (let frame = 0; !sent && frame < 128; frame++) {
      const at = submitted.length;
      sent = buffers.send(points, store, index, Infinity);
      expect(submitted.slice(at).reduce((sum, bytes) => sum + bytes, 0)).toBeLessThanOrEqual(4 << 20);
      expect(buffers.volumes).toBe(before);
    }
    expect(sent).toBe(true);
    buffers.settle(points, store);
  };
  hold(62);
  expect(made).toEqual([64]);
  hold(62, 60);
  expect(made).toEqual([64, 128]);
  submitted.length = 0;
  hold(62, 60, 60);
  expect(made).toEqual([64, 128, 192]);
  expect(Math.max(...submitted)).toBeLessThanOrEqual(4 << 20);
  expect(submitted.reduce((sum, bytes) => sum + bytes)).toBe(128 << 20);
  hold(62, 60, 60, 38);
  expect(made).toEqual([64, 128, 192, 256]);
  hold(62, 60, 60, 38, 290);
  expect(made).toEqual([64, 128, 192, 256, 512]);
  limit = 128 << 20;
  store.clear();
  hold(8);
  expect(made.at(-1)).toBe(8);
  vi.unstubAllGlobals();
});

it('sends 400,000 new points of light over many frames, a few megabytes in each, and draws the matter before until they are all there', async () => {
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
  let most = 0, turns = 0, sum = 0;
  do {
    write.mockClear();
    host.prepare(input);
    host.draw(input);
    const bytes = write.mock.calls.reduce((total, [, , data, , size]) => total + (size ?? (data as ArrayBufferView).byteLength), 0);
    most = Math.max(most, bytes);
    sum += bytes;
    turns++;
  } while (host.lightStats!.lightPrimitiveCount === had && turns < 60);
  expect(sum).toBeGreaterThan(3 * ROWS_A_FRAME_BYTES);
  expect(most).toBeLessThan(ROWS_A_FRAME_BYTES + (1 << 18));
  expect(turns).toBeGreaterThan(3);
  expect(turns).toBeLessThan(20);
}, 60_000);

it('goes on with the hits of the matter that stands while the next is on its way, and never sends a ray of two moments', async () => {
  const sim = strictGpuDevice(), host = valueOf(await FlatHost.create(sim.device, sim.canvas));
  const frames = flightFrames(1), camera = { ...defaultCamera(320, 240), mode: 'fly' as const }, scene = new FlatScene(), space = scene.spaces[scene.space(frames.scene)]!;
  const reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, new FlatScene());
  // source: waters/lit-corners.gpu.ts, the hits are drawn from the corners that stand in the light
  let count = 0, given = 0, stands = 0, hits = 0;
  const comes = (points: number) => {
    count = points;
    const rows = Float32Array.from({ length: 7 * points }, (_, k) => [300 * Math.cos(k), 300 * Math.sin(k), -2000, 0.1, 1e31, 2e30, 2e30][k % 7]!);
    (space as LuminousSpace).light = { address: 'galaxy-test', watts: [1e36, 1.2e36, 1.1e36], parts: [], regions: { key: `regions-${points}`, count: points, rows, takenW: [1e32, 2e31, 2e31] } };
  };
  host.picture.add({ name: 'surface', needs: ['scene'], bytes: 0, chipMs: null, prepare: () => true, draw: () => false, destroy() {},
    get surfaceRevision() { return String(count); },
    giveLight() { given = count; return succeeded(undefined); }, lightStands() { stands = given; },
    encodeSurfaceHits(_, { target }) { hits = stands; target.markWritten(); return succeeded(undefined); } });
  const input = { scene, camera, frames, reading, force: false }, composed: [number, number][] = [];
  let table = 0;
  const show = () => {
    const had = host.lightStats?.lightPrimitiveCount;
    sim.dispatches.length = 0;
    if (host.prepare(input)) host.draw(input);
    const now = host.lightStats?.lightPrimitiveCount;
    if (now !== had) table = now!;
    if (sim.dispatches.some(({ label }) => label === 'Compose light tiles')) composed.push([hits, table]);
  };
  host.lightMode = 'light';
  comes(100);
  show();
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES), 60_000);
  await vi.waitFor(() => expect(host.instrument).toBeDefined(), 60_000);
  await new Promise(resolve => setTimeout(resolve, 0));
  for (let i = 0; i < 4; i++) show();
  const [, few] = composed.at(-1)!;
  expect(composed.at(-1)![0]).toBe(100);
  comes(400_000);
  const before = composed.length;
  for (let i = 0; i < 30; i++) show();
  const later = composed.slice(before), old = later.findIndex(([seen]) => seen === 400_000), many = later.at(-1)![1];
  expect(old).toBeGreaterThan(2);
  expect(later.slice(0, old)).toEqual(Array(old).fill([100, few]));
  expect(later.slice(old)).toEqual(Array(later.length - old).fill([400_000, many]));
  comes(300_000);
  show();
  show();
  const last = composed.length, { lightRestarts } = host.lightStats!;
  comes(200_000);
  for (let i = 0; i < 60; i++) show();
  const tables = new Map<number, number>();
  for (const [seen, rows] of composed.slice(last)) expect(tables.set(seen, tables.get(seen) ?? rows).get(seen), `rows under the hits of ${seen}`).toBe(rows);
  expect(hits).toBe(200_000);
  expect(host.lightStats!.lightRestartsTorn).toBe(0);
  expect(host.lightStats!.lightRestarts! - lightRestarts!).toBeLessThanOrEqual(2);
  host.destroy();
}, 60_000);

it('keeps on the chip what the eye has turned from, up to its room, and the longest rested goes first', () => {
  const store = new VolumeStore(), block = (key: string, vec4s: number): VolumeBlock => ({ key, revision: 0, data: new Float32Array(4 * vec4s) }), frame = (...blocks: VolumeBlock[]) => { store.begin(); for (const one of blocks) store.place(one); store.end(); store.settle(); return [...store.writes()].length; };
  const first = block('first', 1 << 20), second = block('second', 1 << 20), third = block('third', 1 << 20);
  expect(frame(first, second, third)).toBe(3);
  frame(); frame();
  expect(store.block('first')).toBeUndefined();
  expect(frame(second, third)).toBe(0);
});

it('points a block at its tables wherever they lie, and sends all in pieces of any size', () => {
  for (const most of [16, 32, 48, 1 << 20]) {
    const store = new VolumeStore(), chip = new Float32Array(64), words = new Uint32Array(chip.buffer);
    const data = new Float32Array(4), table = { key: 'table', revision: 0, data: Float32Array.of(5, 6, 7, 8, 9) };
    const block: VolumeBlock = { key: 'sky', revision: 1, data, tables: [table], pointers: [{ word: 0, base: 1, table: 'table', at: 0, wordsPerUnit: 1 }, { word: 1, base: 3, at: 0, wordsPerUnit: 1 }] };
    store.staged = true;
    const lay = (...blocks: VolumeBlock[]) => {
      store.begin(); for (const one of blocks) store.place(one); store.end();
      for (let turn = 0; store.waits && turn < 20; turn++) for (const { vec4, data } of store.stage(most)) chip.set(data, 4 * vec4);
      store.settle();
      for (const { vec4, data } of store.writes()) chip.set(data, 4 * vec4);
      const at = 4 * store.first('sky');
      expect([chip[words[at]!], words[at + 1]], `${most} bytes`).toEqual([6, at + 3]);
    };
    lay(block);
    lay({ key: 'before', revision: 0, data: new Float32Array(8) }, block);
    store.clear();
    lay({ key: 'before', revision: 0, data: new Float32Array(8) }, block);
    expect([...joinedBlock(block, 2)].slice(4, 9)).toEqual([5, 6, 7, 8, 9]);
    expect(new Uint32Array(joinedBlock(block, 2).buffer)[0]).toBe(13);
  }
});

it('tells where a block lies in the table that stands until the one under way is whole, also when all places are given anew', () => {
  const store = new VolumeStore(), data = (revision: number): VolumeBlock => ({ key: 'waves', revision, data: new Float32Array(4 * 20_000).fill(revision) });
  store.staged = true;
  const lay = (revision: number) => { store.begin(); store.place(data(revision)); store.end(); };
  const sent = () => { while (store.waits) store.stage(1 << 18); store.settle(); };
  lay(1);
  sent();
  const old = store.first('waves');
  expect(store.standing('waves')).toBe(old);
  lay(2);
  expect(store.first('waves')).not.toBe(old);
  store.stage(1 << 17);
  expect(store.standing('waves')).toBe(old);
  sent();
  expect(store.standing('waves')).toBe(store.first('waves'));
  const before = store.standing('waves');
  store.clear();
  expect(store.standing('waves')).toBe(before);
});

it('shares the remaining frame allowance, switches complete point tables and shrinks after releasing the tail', () => {
  const sim = strictGpuDevice(), buffers = new MatterBuffers(sim.device), points = new PointPlaces(16), volumes = new VolumeStore();
  const index = new Uint32Array(4), limit = 128 << 20, step = 4 << 20;
  const list = (key: string, bytes: number) => ({ key, id: {}, parts: [new Float32Array(bytes / 4).fill(7)] });
  const low = list('low', step + 16), high = list('high', 3 * step);
  const begin = (lists: typeof low[], nowS: number) => {
    points.arrange(lists, 16);
    buffers.begin(points, volumes, index, limit, nowS);
  };
  const send = (leftBytes = step) => buffers.send(points, volumes, index, Infinity, Object.assign(new CopyBudget(), { leftBytes }));
  begin([low], 0);
  expect(send()).toBe(true);
  buffers.settle(points, volumes, 0);
  expect(buffers.volumes!.size).toBe(16);
  const old = buffers.prims!;
  expect(old.size).toBe(2 * step);
  begin([low, high], 1);
  expect(send(step / 2)).toBe(false);
  expect(sim.encoder.copyBufferToBuffer.mock.calls.at(-1)![4]).toBe(step / 2);
  expect(send()).toBe(false);
  expect(buffers.prims).toBe(old);
  expect(send()).toBe(true);
  buffers.settle(points, volumes, 1);
  const large = buffers.prims!;
  expect(large.size).toBe(5 * step);
  begin([low], 2);
  expect(send()).toBe(true);
  buffers.settle(points, volumes, 2);
  expect(buffers.due(61.99)).toBe(false);
  expect(buffers.due(62)).toBe(true);
  begin([low], 62);
  expect(send()).toBe(false);
  expect(buffers.prims).toBe(large);
  expect(send()).toBe(true);
  buffers.settle(points, volumes, 62);
  expect(buffers.prims!.size).toBe(2 * step);
  expect(buffers.prims).not.toBe(old);
  buffers.destroy();
  vi.unstubAllGlobals();
});

// source: MEASURED, Earth from space on the chip (2 January 2027): one sky is 81.5 MB, the buffer of all volumes grew from 192 to 320 MB when the next sky came, and its first use took 106 ms, over the guard
it('holds a sky and the one that comes after it in a buffer of their own, each once, however they pass into each other', () => {
  const SKY = 1 << 15, AIR = 1 << 13, sim = strictGpuDevice(), buffers = new MatterBuffers(sim.device), points = new PointPlaces(16), volumes = new VolumeStore(), index = new Uint32Array(4);
  volumes.staged = true;
  const table = (key: string): VolumeBlock => ({ key, revision: 1, data: new Float32Array(4 * SKY).fill(Number(key.at(-1))) }), one = table('sky 1'), two = table('sky 2'), three = table('sky 3');
  let revision = 0, mostSky = 0;
  const made = vi.spyOn(sim.device, 'createBuffer'), skiesMade = () => made.mock.calls.filter(([{ label }]) => label === 'Skies').length;
  const shows = (...tables: VolumeBlock[]) => {
    volumes.begin();
    volumes.place({ key: 'air', revision: 1, data: new Float32Array(4 * AIR) });
    const first = volumes.place({ key: 'clouds/world', revision: ++revision, data: new Float32Array(4 * 4), sky: true, tables, pointers: tables.map(({ key }, word) => ({ word, base: 0, table: key, at: 0, wordsPerUnit: 4 })) });
    volumes.end();
    buffers.begin(points, volumes, index, 1 << 28);
    while (!buffers.send(points, volumes, index, Infinity));
    buffers.settle(points, volumes);
    // source: screen.gpu.ts, a small block that changes is written where it stands once the tables stand
    for (const { vec4, data } of volumes.sky.writes()) sim.device.queue.writeBuffer(buffers.skies!, 16 * vec4, data as Float32Array<ArrayBuffer>);
    mostSky = Math.max(mostSky, volumes.sky.vec4s);
    const chip = new Float32Array((buffers.skies as unknown as StrictBuffer).data), heads = new Uint32Array(chip.buffer);
    return tables.map((_, i) => chip[4 * heads[4 * first + i]!]);
  };
  expect(shows(one)).toEqual([1]);
  expect(skiesMade()).toBe(1);
  expect(shows(one, two)).toEqual([1, 2]);
  expect(shows(two)).toEqual([2]);
  expect(skiesMade(), 'buffers made for a second sky').toBe(1);
  expect(shows(two, three)).toEqual([2, 3]);
  expect(shows(three)).toEqual([3]);
  expect(volumes.vec4s, 'the volumes hold nothing of a sky').toBe(AIR);
  expect(mostSky / SKY, 'skies that lie there at once').toBeLessThan(3.1);
  buffers.destroy();
});

it('tells while the table of the volumes is copied into another, and not while it grows within its own', () => {
  const { device } = strictGpuDevice({ stats: { lit: 1, totalSamples: 1, maxSamples: 1, refWm2Sr: 1 } }), places = new PointPlaces(16), volumes = new VolumeStore(), buffers = new MatterBuffers(device);
  const lay = (key: string, vec4s: number) => {
    volumes.staged = true;
    volumes.begin();
    for (const [name, room] of Object.entries({ ...laid, [key]: laid[key] = vec4s })) volumes.place({ key: name, revision: 1, room, data: new Float32Array(4) });
    volumes.end();
    places.arrange([], 16);
    buffers.begin(places, volumes, new Uint32Array(4), 1 << 28);
    const copies = buffers.copiesVolumes;
    while (!buffers.send(places, volumes, new Uint32Array(4), 1 << 24)) continue;
    buffers.settle(places, volumes);
    expect(buffers.copiesVolumes).toBe(false);
    return copies;
  }, laid: Record<string, number> = {};
  lay('first', 1 << 10);
  expect(lay('little', 16)).toBe(false);
  expect(lay('large', 1 << 20)).toBe(true);
});

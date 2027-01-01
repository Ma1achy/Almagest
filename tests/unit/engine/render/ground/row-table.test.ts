import { expect, it } from 'vitest';
import type { Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { FlatRows } from '../../../../../src/engine/render/debug-picture/rows';
import { ROWS_A_FRAME_BYTES, RowRoom } from '../../../../../src/engine/render/debug-picture/rows/places';
import { RowTable } from '../../../../../src/engine/render/debug-picture/rows/upload.gpu';
import { gatherSoil } from '../../../../../src/engine/render/frame/soil';
import { RELIEF_WORDS } from '../../../../../src/engine/render/ground/relief';
import type { FrameReading } from '../../../../../src/engine/render/level/world';
import { FACETS, HEADER, SOIL_WORDS } from '../../../../../src/engine/render/matter/surface/soil';
import type { PageMaker } from '../../../../../src/kinds/land/planet/land/page/maker';
import type { PageName } from '../../../../../src/kinds/land/planet/land/page/table';
import { FlatGround, type Patch } from '../../../../../src/session/things/ground';
import { over, patchFrom, rough } from '../../../kinds/land/planet/land/ground/under';
import { recording } from '../gpu/recording';

const USAGE = { STORAGE: 128, COPY_DST: 8, COPY_SRC: 4 };
const wordsOf = (buffer: unknown) => (buffer as { words: Uint32Array }).words;

function chip(most = 1 << 30) {
  Object.assign(globalThis, { GPUBufferUsage: USAGE });
  const writes: { label: string; bytes: number }[] = [], made: string[] = [];
  const device = recording<GPUDevice>({
    limits: { maxBufferSize: most, maxStorageBufferBindingSize: most },
    createBuffer({ size, label }: GPUBufferDescriptor) { made.push(label!); return { size, label, words: new Uint32Array(size / 4), destroy() {} }; },
    createCommandEncoder: () => ({
      copyBufferToBuffer(from: unknown, a: number, to: unknown, b: number, bytes: number) { wordsOf(to).set(wordsOf(from).subarray(a / 4, (a + bytes) / 4), b / 4); },
      finish() {},
    }),
    queue: { submit() {}, writeBuffer(to: GPUBuffer, at: number, from: ArrayBuffer, start: number, bytes: number) {
      wordsOf(to).set(new Uint32Array(from, start, bytes / 4), at / 4);
      writes.push({ label: to.label, bytes });
    } },
  });
  return { device, writes, made };
}

const pageAt = (n: number) => ({ tile: { face: 0, level: 6, i: 3 * (n % 20), j: 3 * Math.floor(n / 20) }, names: ['dust'], radiusM: 1e6, pointsM: Array.from({ length: 25 }, (_, k) => [1e6, 10 * (k % 5), 10 * Math.floor(k / 5)]),
  rows: new Uint32Array(SOIL_WORDS - HEADER).fill(n + 1), relief: new Float32Array(RELIEF_WORDS).fill(n + 1) });

function gathered(scene: FlatScene, pages: ReturnType<typeof pageAt>[]) {
  scene.clear();
  const made = pages.map((page, n) => ({ level: 'ground', address: '10/273/448/247/0>8/12/3/0/17>A1>ground ' + [0, 6, page.tile.i, page.tile.j].join('/'), ends: [(n + 1) * 3 * FACETS], page }));
  const reading = { made, bytes: 0, faults: [] } as unknown as FrameReading;
  gatherSoil(reading, scene);
  return reading;
}

it('writes one row when the ground grows by one page, also where the table has to grow with it', () => {
  const { device, writes, made } = chip(), worker = new FlatScene(), page = new FlatScene();
  const soil = new RowTable(device, 'Ground pages'), relief = new RowTable(device, 'Ground relief'), pages = Array.from({ length: 40 }, (_, n) => pageAt(n));
  const send = () => {
    writes.length = 0;
    gathered(worker, pages);
    page.apply({ spaces: [], edits: worker.take([]) });
    soil.send(page.soil);
    relief.send(page.relief);
  };
  send();
  for (let n = 40; n < 90; n++) {
    pages.splice(n % 7, 0, pageAt(n));
    send();
    expect(writes.filter(({ label }) => label === 'Ground relief')).toEqual([{ label: 'Ground relief', bytes: 4 * RELIEF_WORDS }]);
  }
  expect(made.filter(label => label === 'Ground relief').length).toBeLessThan(7);
  const anew = new RowTable(device, 'anew'), same = (table: RowTable, rows: FlatRows) => {
    anew.destroy();
    anew.send(rows);
    const length = rows.count * rows.stride;
    expect(Buffer.compare(Buffer.from(wordsOf(table.buffer).slice(0, length).buffer), Buffer.from(wordsOf(anew.buffer).slice(0, length).buffer))).toBe(0);
  };
  same(relief, page.relief);
  same(soil, page.soil);
});

it('gives the rows of a world that is left to the next, and keeps the others where they are', () => {
  const scene = new FlatScene(), first = Array.from({ length: 30 }, (_, n) => pageAt(n)), second = Array.from({ length: 30 }, (_, n) => pageAt(n + 40));
  gathered(scene, first);
  for (let n = 1; n <= 30; n++) {
    gathered(scene, [...first.slice(n), ...second.slice(0, n)]);
    expect(scene.relief.count).toBeLessThanOrEqual(30);
  }
});

it('is no longer than the device binds at once', () => {
  const { device } = chip(4 * RELIEF_WORDS * 50), scene = new FlatScene(), table = new RowTable(device, 'Ground relief');
  gathered(scene, Array.from({ length: 48 }, (_, n) => pageAt(n)));
  table.send(scene.relief);
  expect(table.bytes).toBe(4 * RELIEF_WORDS * 50);
});

function flown() {
  const R = 1e6, height = rough(R), scene = new FlatScene(), page = new FlatScene();
  const { device, writes } = chip(), tables = [page.patches, page.soil, page.relief].map((rows, n) => ({ rows, table: new RowTable(device, 'rows ' + n) }));
  let frames = 0;
  const world = () => new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4 }, R, () => {}, { stop() {}, ask: (job, done) => { done(patchFrom(height, job as unknown as PageName), 0); } } as PageMaker<Patch>);
  const view = (at: Vec3, up = 3000) => ({ ...over(at, up, R), focalPx: 260, widthPx: 400, heightPx: 260 });
  const [one, two] = [{ ground: world(), view: view([1, .2, .1]) }, { ground: world(), view: view([.1, 1, .3]) }];
  let nowS = 0, most = 0, room = new RowRoom();
  const frame = ({ ground, view }: typeof one) => {
    nowS += 1 / 60;
    scene.clear();
    const patches = ground.select(view, true, nowS, room = room.next()), made: object[] = [], shown = new Set<string>();
    for (const patch of patches) {
      ground.flat(scene, scene.space({ id: 'ground' } as never), patch, view);
      const { face, level, i, j } = patch.name, own = patch.slot >= 0 && ground.page(patch);
      if (own) shown.add([face, level, i, j].join('/'));
      made.push({ level: 'ground', address: '10/273/448/247/0>8/12/3/0/17>A1>ground ' + [face, level, i, j].join('/'), ends: scene.groups.map(rows => rows.count), ...own ? { page: own } : { pendingGround: true } });
    }
    ground.end();
    gatherSoil({ made, faults: [], bytes: 0 } as unknown as FrameReading, scene);
    page.apply({ spaces: [], edits: scene.take([]) });
    writes.length = 0;
    for (const { rows, table } of tables) if (rows.count) table.send(rows);
    const bytes = writes.reduce((sum, write) => sum + write.bytes, 0);
    if (++frames % 10 === 0) for (const { rows, table } of tables) if (rows.count) {
      const length = rows.count * rows.stride;
      expect(Buffer.compare(Buffer.from(wordsOf(table.buffer).buffer, 0, 4 * length), Buffer.from(rows.words.buffer, 0, 4 * length)), 'the chip holds every row of the page in the same frame').toBe(0);
    }
    if (ground.whole) for (let face = 0; face < 6; face++) expect(shown.has(face + '/0/0/0')).toBe(true);
    for (const name of shown) {
      const [face, level, i, j] = name.split('/').map(Number) as [number, number, number, number];
      if (level) expect(shown.has([face, level - 1, i >> 1, j >> 1].join('/'))).toBe(true);
    }
    most = Math.max(most, bytes);
    return { bytes, pages: shown.size, lacking: patches.some(({ slot }) => slot < 0) };
  };
  const settle = (at: typeof one) => {
    let last = frame(at);
    for (let n = 0, quiet = 0; n < 400 && quiet < 4; n++) { quiet = last.bytes || last.lacking || at.ground.passing ? 0 : quiet + 1; last = frame(at); }
    return last;
  };
  return { one, two, frame, settle, view, most: () => most, close() { one.ground.close(); two.ground.close(); } };
}

it('stays within its bytes a frame on a jump, with the coarser ground in the picture until the finer has come', () => {
  const { one, two, settle, most, close } = flown(), before = settle(one);
  one.ground.rest();
  settle(two);
  two.ground.rest();
  expect(settle(one)).toEqual(before);
  expect(before.pages * 4 * RELIEF_WORDS).toBeGreaterThan(3 * ROWS_A_FRAME_BYTES);
  console.log('pages', before.pages, 'most bytes a frame', most());
  expect(most()).toBeLessThanOrEqual(ROWS_A_FRAME_BYTES);
  close();
});

it('stays within its bytes a frame on a flight upward by half a hundredth of the height a frame', () => {
  const { one, frame, settle, view, most, close } = flown();
  settle(one);
  for (let n = 0, up = 3000; n < 120; n++) frame({ ...one, view: view([1, .2, .1], up *= 1.005) });
  console.log('most bytes a frame', most());
  expect(most()).toBeLessThanOrEqual(ROWS_A_FRAME_BYTES);
  close();
});

it('stays within its bytes a frame on a flight upward by 3 hundredths of the height a frame', () => {
  const { one, frame, settle, view, most, close } = flown();
  settle(one);
  for (let n = 0, up = 3000; n < 120; n++) frame({ ...one, view: view([1, .2, .1], up *= 1.03) });
  console.log('most bytes a frame, fast', most());
  close();
  expect(most()).toBeLessThanOrEqual(ROWS_A_FRAME_BYTES);
});

// Open on 1 January 2027: 6.7 MB in one frame of 920 pages in Node, where the bound is 3; the next frames write less until it is made up
it.fails('stays within its bytes a frame when the eye turns about', () => {
  const { one, frame, settle, most, close } = flown(), [right, down, back] = one.view.axes, large = { focalPx: 900, widthPx: 1512, heightPx: 945 };
  settle({ ...one, view: { ...one.view, ...large } });
  for (let n = 0; n < 60; n++) frame({ ...one, view: { ...one.view, ...large, axes: [right.map(x => -x) as Vec3, down, back.map(x => -x) as Vec3] } });
  console.log('most bytes a frame, turned about', most());
  close();
  expect(most()).toBeLessThanOrEqual(ROWS_A_FRAME_BYTES);
});

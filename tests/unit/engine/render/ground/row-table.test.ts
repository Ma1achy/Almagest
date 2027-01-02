import { expect, it } from 'vitest';
import { broken } from '../../../../../src/core/result';
import type { Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { FlatRows } from '../../../../../src/engine/render/debug-picture/rows';
import { PAGES_SHARE, ROWS_A_FRAME_BYTES, RowRoom } from '../../../../../src/engine/render/debug-picture/rows/places';
import { RowsAhead } from '../../../../../src/engine/render/debug-picture/rows/ahead.gpu';
import { RowTable, prepareRowTables, rowsNeedRoom } from '../../../../../src/engine/render/debug-picture/rows/upload.gpu';
import { CopyBudget } from '../../../../../src/engine/render/memory/room';
import { SentBytes } from '../../../../../src/engine/render/memory/sent.gpu';
import { gatherSoil } from '../../../../../src/engine/render/frame/soil';
import { RELIEF_WORDS } from '../../../../../src/engine/render/ground/relief';
import type { FrameReading } from '../../../../../src/engine/render/level/world';
import { FACETS, HEADER, SOIL_WORDS } from '../../../../../src/engine/render/matter/surface/soil';
import type { PageMaker } from '../../../../../src/kinds/land/planet/land/page/maker';
import type { PageName } from '../../../../../src/kinds/land/planet/land/page/table';
import { inPicture } from '../../../../../src/session/things/wishes';
import { patchOf } from '../../../../../src/kinds/land/planet/land/ground/ask';
import { FlatGround, type Patch } from '../../../../../src/session/things/ground';
import { over, patchFrom, rough } from '../../../kinds/land/planet/land/ground/under';
import { recording } from '../gpu/recording';
import { waterVertex } from '../../../helpers/water';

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
    queue: { submit() {}, writeTexture() {}, writeBuffer(to: GPUBuffer, at: number, from: ArrayBuffer, start: number, bytes: number) {
      wordsOf(to).set(new Uint32Array(from, start, bytes / 4), at / 4);
      writes.push({ label: to.label, bytes });
    } },
  });
  return { device, writes, made };
}

function sendPrepared(table: RowTable, rows: FlatRows) {
  while (table.buffer && !table.fits(rows.bytes)) table.prepare(rows, rows.bytes, new CopyBudget());
  return table.send(rows);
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
    sendPrepared(soil, page.soil);
    sendPrepared(relief, page.relief);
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
  scene.reliefPlaces.most = 30;
  gathered(scene, first);
  for (let n = 1; n <= 30; n++) {
    gathered(scene, [...first.slice(n), ...second.slice(0, n)]);
    expect(scene.relief.count).toBeLessThanOrEqual(30);
  }
});

it('leaves the relief of a world that is left where it lies, sends none of it again on the return, and gives up the longest left first', () => {
  const scene = new FlatScene(), page = new FlatScene(), worlds = [0, 1, 2].map(w => Array.from({ length: 20 }, (_, n) => pageAt(n + 20 * w)));
  scene.reliefPlaces.most = 50;
  const sent = (pages: ReturnType<typeof pageAt>[]) => {
    gathered(scene, pages);
    page.apply({ spaces: [], edits: scene.take([]) });
    let rows = 0;
    page.relief.flush(false, (from, to) => { rows += (to - from) / RELIEF_WORDS; });
    return rows;
  };
  expect(sent(worlds[0]!)).toBe(20);
  expect(sent(worlds[1]!)).toBe(20);
  expect(sent(worlds[0]!)).toBe(0);
  expect(sent(worlds[2]!)).toBe(20);
  expect(scene.relief.count).toBeLessThanOrEqual(50);
  expect(sent(worlds[0]!)).toBe(0);
  expect(sent(worlds[1]!)).toBe(10);
  scene.reliefPlaces.mostResting = 5;
  expect(sent(worlds[1]!)).toBe(0);
  expect(scene.reliefPlaces.resting).toBe(5);
  for (const { relief } of worlds[1]!) {
    const at = scene.reliefPlaces.keep(relief)! * RELIEF_WORDS;
    expect(page.relief.floats[at + RELIEF_WORDS - 1]).toBe(relief[RELIEF_WORDS - 1]);
  }
});

it('is no longer than the device binds at once', () => {
  const { device } = chip(4 * RELIEF_WORDS * 50), scene = new FlatScene(), table = new RowTable(device, 'Ground relief');
  gathered(scene, Array.from({ length: 48 }, (_, n) => pageAt(n)));
  table.send(scene.relief);
  expect(table.bytes).toBe(4 * RELIEF_WORDS * 50);
});

const R = 1e6;
function flown() {
  const height = rough(R), scene = new FlatScene(), page = new FlatScene();
  const { device, writes } = chip(), tables = [page.patches, page.soil, page.relief].map((rows, n) => ({ rows, table: new RowTable(device, 'rows ' + n) }));
  interface Answer { edits: ReturnType<FlatScene['take']>; names: Set<string>; lacking: boolean; whole: boolean }
  const ahead = new RowsAhead<Answer>(() => device, () => device.limits.maxStorageBufferBindingSize, () => [0, 5, 8],
    [], edits => rowsNeedRoom(page.tables, edits), true);
  let pictured: Pick<Answer, 'names' | 'lacking' | 'whole'> = { names: new Set(), lacking: true, whole: false };
  let frames = 0;
  const world = () => new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4 }, R, () => {}, { stop() {}, ask: (job, done) => { done(patchFrom(height, job as unknown as PageName), 0); } } as PageMaker<Patch>);
  const view = (at: Vec3, up = 3000) => ({ ...over(at, up, R), focalPx: 260, widthPx: 400, heightPx: 260 });
  const [one, two] = [{ ground: world(), view: view([1, .2, .1]) }, { ground: world(), view: view([.1, 1, .3]) }];
  let nowS = 0, most = 0, room = new RowRoom();
  const select = ({ ground, view }: typeof one): Answer => {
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
    return { edits: scene.take([]), names: shown, lacking: patches.some(({ slot }) => slot < 0), whole: ground.whole };
  };
  const frame = (at: typeof one) => {
    nowS += 1 / 60;
    writes.length = 0;
    const draw = (answer: Answer, staged?: Parameters<FlatScene['applyRows']>[1]) => {
      page.applyRows(answer.edits, staged);
      for (const { rows, table } of tables) if (rows.count) table.send(rows);
      pictured = answer;
    };
    if (!ahead.holds) {
      const answer = select(at);
      if (!ahead.hold(answer)) draw(answer);
    }
    if (ahead.holds) {
      const next = ahead.next(0, edits => !prepareRowTables(page.tables, edits, new CopyBudget(), nowS).waiting);
      if (next && !('laterRows' in next.news)) draw(next.news, next.ahead);
    }
    const bytes = writes.reduce((sum, write) => sum + write.bytes, 0);
    if (++frames % 10 === 0) for (const { rows, table } of tables) if (rows.count) {
      const length = rows.count * rows.stride;
      expect(Buffer.compare(Buffer.from(wordsOf(table.buffer).buffer, 0, 4 * length), Buffer.from(rows.words.buffer, 0, 4 * length)), 'the chip holds every row of the page in the same frame').toBe(0);
    }
    const { names, whole, lacking } = pictured;
    if (whole) for (let face = 0; face < 6; face++) expect(names.has(face + '/0/0/0')).toBe(true);
    for (const name of names) {
      const [face, level, i, j] = name.split('/').map(Number) as [number, number, number, number];
      if (level) expect(names.has([face, level - 1, i >> 1, j >> 1].join('/'))).toBe(true);
    }
    most = Math.max(most, bytes);
    return { bytes, names, pages: names.size, lacking: lacking || ahead.holds };
  };
  const settle = (at: typeof one) => {
    let last = frame(at);
    for (let n = 0, quiet = 0; n < 400 && quiet < 4; n++) { quiet = last.bytes || last.lacking || at.ground.passing ? 0 : quiet + 1; last = frame(at); }
    return last;
  };
  return { one, two, frame, settle, view, most: () => most, close() { ahead.close(); one.ground.close(); two.ground.close(); } };
}

it('stays within its bytes a frame on a jump, with the coarser ground in the picture until the finer has come', () => {
  const { one, two, settle, most, close } = flown(), before = settle(one);
  one.ground.rest();
  settle(two);
  two.ground.rest();
  const after = settle(one);
  expect([...after.names].sort()).toEqual([...before.names].sort());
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

it('stays within its bytes a frame when the eye turns about, and finds ground there that is at most one level too coarse', () => {
  const { one, frame, settle, most, close } = flown(), large = { focalPx: 600, widthPx: 1000, heightPx: 620 }, ahead = { ...one.view, ...large };
  settle({ ...one, view: ahead });
  const up = ahead.eye.map(x => x / Math.hypot(...ahead.eye)), about = { ...ahead, axes: ahead.axes.map(axis => { const along = axis.reduce((sum, x, k) => sum + x * up[k]!, 0); return axis.map((x, k) => 2 * along * up[k]! - x) as Vec3; }) as [Vec3, Vec3, Vec3] };
  const shown = frame({ ...one, view: about }).names, wanted = settle({ ...one, view: about }).names;
  for (const name of wanted) {
    const [face, level, i, j] = name.split('/').map(Number) as [number, number, number, number];
    const key = [face, level - 1, i >> 1, j >> 1].join('/');
    if (level && inPicture(about, patchOf(R / 1000, face, level, i, j).mid.map(x => x * R / 1000) as Vec3, patchOf(R / 1000, face, level, i, j).reach)) expect(shown.has(key), name).toBe(true);
  }
  console.log('most bytes a frame, turned about', most());
  close();
  expect(most()).toBeLessThanOrEqual(ROWS_A_FRAME_BYTES);
});

it('sends more in a frame while frames have time to spare, and never less than the named number when they have none', () => {
  const wholeMB = (frameMs: (sentMB: number) => number, frames = 60) => {
    let room = new RowRoom().next(), most = 0;
    for (let n = 0; n < frames; n++) {
      const sentMB = room.leftBytes / 2 ** 20;
      room.leftBytes = 0;
      room = room.next(frameMs(sentMB));
      most = Math.max(most, room.wholeBytes);
    }
    return { at: room.wholeBytes / 2 ** 20, most: most / 2 ** 20 };
  };
  const least = ROWS_A_FRAME_BYTES / 2 ** 20;
  expect(wholeMB(() => 40)).toEqual({ at: least, most: least });
  expect(wholeMB(sentMB => 14 + sentMB)).toEqual({ at: least, most: least });
  // source: places.ts, a frame of six a second is slow for other work, and a fifth of it carries 11 MB
  expect(wholeMB(() => 1000 / 6, 2).at).toBeCloseTo(1000 / 6 / 5 / 3, 1);
  expect(wholeMB(sentMB => 1 + .5 * sentMB).at).toBe(12);
  const between = wholeMB(sentMB => 4 + 1.5 * sentMB);
  expect(between.at).toBeGreaterThan(least);
  expect(PAGES_SHARE * between.most * 1.5 + 4).toBeLessThan(1000 / 60);
  const idle = new RowRoom().next();
  expect(idle.next(1).next(1).wholeBytes).toBe(ROWS_A_FRAME_BYTES);
});

it('brings more rows than a frame may send in parts, draws the last whole rows meanwhile, and lays the new ones all at once', () => {
  const { device, writes } = chip(), worker = new FlatScene(), page = new FlatScene(), bound = ROWS_A_FRAME_BYTES;
  const tables = [page.soil, page.relief].map((rows, n) => ({ rows, table: new RowTable(device, 'rows ' + n) }));
  type News = { spaces: []; edits: ReturnType<FlatScene['take']>; n: number };
  const ahead = new RowsAhead<News>(() => device, () => 1 << 30, () => [0, 5, 8]), shown: number[] = [], sent: number[] = [];
  const pages = Array.from({ length: 200 }, (_, n) => pageAt(n)), image = () => tables.map(({ table }) => table.buffer && wordsOf(table.buffer).slice());
  const lay = (news: News, parts?: Parameters<FlatScene['apply']>[1]) => {
    page.apply(news, parts);
    for (const { rows, table } of tables) sendPrepared(table, rows);
    for (const { rows, table } of tables) expect(Buffer.compare(Buffer.from(wordsOf(table.buffer).buffer, 0, rows.bytes), Buffer.from(rows.words.buffer, 0, rows.bytes))).toBe(0);
    shown.push(news.n);
  };
  const frame = (news?: News) => {
    writes.length = 0;
    const before = image(), count = shown.length;
    if (news && !ahead.hold(news)) lay(news);
    else { const next = ahead.next(); if (next && !('laterRows' in next.news)) lay(next.news, next.ahead); }
    if (shown.length === count) expect(image()).toEqual(before);
    sent.push(writes.reduce((sum, { bytes }) => sum + bytes, 0));
  };
  const news = (n: number, of: typeof pages): News => { gathered(worker, of); return { spaces: [], edits: worker.take([]), n }; };
  frame(news(0, pages.slice(0, 10)));
  expect(shown).toEqual([0]);
  frame(news(1, pages));
  frame(news(2, [...pages.slice(0, 150), pageAt(300)]));
  while (ahead.holds) frame();
  frame(news(3, [...pages.slice(0, 149), pageAt(301)]));
  expect(shown).toEqual([0, 1, 2, 3]);
  expect(Math.max(...sent)).toBeLessThanOrEqual(bound);
  expect(sent.reduce((a, b) => a + b, 0)).toBeGreaterThan(3 * bound);
});

it('does not let the first ground wait for the water, which follows in parts', () => {
  const { device, writes } = chip(), worker = new FlatScene(), page = new FlatScene();
  const water = new RowTable(device, 'water'), soil = new RowTable(device, 'soil'), relief = new RowTable(device, 'relief');
  const ahead = new RowsAhead<{ edits: ReturnType<FlatScene['take']> }>(() => device, () => 1 << 30, () => [0, 5, 6, 7, 8], [6, 7]);
  gathered(worker, Array.from({ length: 20 }, (_, n) => pageAt(n)));
  const words = new Float32Array(worker.water.stride - 8).fill(3);
  for (let n = 0; n < 40_000; n++) waterVertex(worker, 0, [n, 1, 2], words);
  expect(worker.water.bytes).toBeGreaterThan(2 * ROWS_A_FRAME_BYTES);
  expect(ahead.hold({ edits: worker.take([]) }, 0, false)).toBe(true);
  const counts: [number, number][] = [];
  while (ahead.holds) {
    writes.length = 0;
    const next = ahead.next();
    if (next) { page.applyRows(next.news.edits, next.ahead); for (const [table, rows] of [[soil, page.soil], [relief, page.relief], [water, page.water]] as const) sendPrepared(table, rows); }
    expect(writes.reduce((sum, { bytes }) => sum + bytes, 0)).toBeLessThanOrEqual(ROWS_A_FRAME_BYTES);
    counts.push([page.relief.count, page.water.count]);
  }
  expect(counts[0]).toEqual([20, 0]);
  expect(counts.at(-1)).toEqual([20, 40_000]);
  expect(Buffer.compare(Buffer.from(wordsOf(water.buffer).buffer, 0, page.water.bytes), Buffer.from(worker.water.words.buffer, 0, worker.water.bytes))).toBe(0);
});

it('counts what all others send into the same bound, and keeps half of the named number for the rows', () => {
  const { device } = chip(), sent = SentBytes.on(device.queue), rows = new FlatScene().relief, table = new RowTable(device, 'rows'), other = device.createBuffer({ label: 'stars', size: 4096, usage: 0 });
  rows.dirty(rows.next());
  table.send(rows);
  device.queue.writeBuffer(other, 0, new Float32Array(1024).buffer, 0, 4096);
  expect([sent.total - sent.rows, sent.others(), sent.others()]).toEqual([4096, 4096, 0]);
  expect(SentBytes.on(device.queue)).toBe(sent);
  const mb = 2 ** 20;
  expect(new RowRoom().next(undefined, mb).leftBytes).toBeCloseTo(PAGES_SHARE * 2 * mb);
  expect(new RowRoom().next(undefined, 50 * mb).leftBytes).toBeCloseTo(PAGES_SHARE * 1.5 * mb);
});

it('gives ground as many rows as a long picture can send, also where the page itself was quick, and no quick one more than before', () => {
  const mb = 1 << 20, pages = (frameMs: number, pictureMs: number) => new RowRoom().next(frameMs, 3 * mb, 0, pictureMs).leftBytes;
  expect(pages(41, 1800) / mb).toBeCloseTo(PAGES_SHARE * (32 - 3));
  expect(pages(41, 41)).toBeCloseTo(PAGES_SHARE * 1.5 * mb);
  expect(pages(6, 1000 / 60)).toBe(new RowRoom().next(6, 3 * mb).leftBytes);
  const slow = new RowRoom().next(41, 0, 0, 800);
  expect(new RowRoom().next(41, 0, 0, 300).wholeBytes / mb).toBeCloseTo(300 / 5 / 3);
  expect(slow.wholeBytes / mb, 'however long it stands').toBe(32);
  expect(slow.next(6).wholeBytes, 'what a quick picture sends keeps its most').toBe(12 * mb);
});

it('shares the remaining room across tables even when their edits cannot fit in one chip buffer', () => {
  const deviceBytes = 64, { device, writes } = chip(deviceBytes), worker = [new FlatRows(1), new FlatRows(1)];
  const page = worker.map(() => new FlatRows(1)), tables = page.map((_, n) => new RowTable(device, 'table ' + n));
  const ahead = new RowsAhead<{ edits: ReturnType<FlatRows['take']>[]; rowsBytes: number }>(() => device, () => deviceBytes, () => [0, 1], [], undefined, true);
  for (const [n, rows] of worker.entries()) for (let i = 0; i < 12; i++) {
    const at = rows.next();
    rows.words[at] = n * 12 + i + 1;
    rows.dirty(at);
  }
  expect(ahead.hold({ edits: worker.map(rows => rows.take()), rowsBytes: deviceBytes })).toBe(true);
  const other = device.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(other, 0, new Uint32Array(4).buffer, 0, 16);
  expect(ahead.next(16)).toBeUndefined();
  expect(writes.reduce((total, { bytes }) => total + bytes, 0)).toBe(deviceBytes);
  writes.length = 0;
  const staged = ahead.next();
  if (!staged) broken('The next frame can fit the rest of the rows');
  for (const [n, rows] of page.entries()) {
    rows.apply(staged.news.edits[n]!, staged.ahead?.[n]);
    const table = tables[n]!;
    table.send(rows);
    expect(wordsOf(table.buffer).slice(0, rows.count)).toEqual(worker[n]!.words.slice(0, rows.count));
  }
  expect(writes.reduce((total, { bytes }) => total + bytes, 0)).toBe(48);
});

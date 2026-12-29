import { expect, it, vi } from 'vitest';
import { FlatScene } from '../../src/engine/flat-scene';
import { FlatTransfer } from '../../src/session/old-stage/transfer';
import { CatalogueMarks } from '../../src/session/old-stage/catalogue';
import { SkyFlow } from '../../src/session/sky-flow';
import { publish } from '../../src/session/sky-answer';
import { SkySearch } from '../../src/session/sky-search';
import { pickRows } from '../../src/universe/entries';
import { FlatCatalogue } from '../../src/universe/flat-catalogue';
import { Found } from '../../src/universe/found';
import { HOME } from '../../src/universe/home';
import { ENTRY_BYTES, type FarEntries, type Vec3 } from '../../src/universe/interface';
import { TODAY } from '../../src/universe/now';
import { Pool, type Call, type Post } from '../../src/universe/pool';
import { LIST_BYTES } from '../../src/universe/sky-budget';
import { nmgyOfMagnitude } from '../../src/universe/units';
import { prepareSky } from '../../src/universe/sky-batch';
import { sceneSizes, type View } from '../../src/universe/sky';
import { entries, record } from './universe-fake';

const at = record(HOME).place, eye: Vec3 = [0, 0, 0], axis: Vec3 = [0, 0, -1];
const field = { at, eye, axis, half: .5 };
const axes: [Vec3, Vec3, Vec3] = [[1,0,0], [0,1,0], [0,0,1]];

function neighbours() {
  const e = entries(), view = new DataView(e.gpu);
  for (let i = 0; i < e.count; i++) {
    for (let a = 0; a < 3; a++) view.setInt32(i * ENTRY_BYTES + 4 * a, at.cell[a]! - (a === 2 ? 20 : 0), true);
    e.offset.set([i % 2 ? .1 : -.1, 0, 0], 3 * i);
  }
  return e;
}

it('publishes both neighbouring sky tiles together, including the last empty reply', async () => {
  const ports: Post[] = [], calls: number[] = [];
  const pool = new Pool(2, () => {
    const port: Post = { onmessage: null, postMessage(m) {
      const c = m as Call;
      if (c.method === 'stream') calls.push(c.id);
    }};
    ports.push(port);
    return port;
  });
  const store = new Found(at), search = new SkySearch(pool, {}, TODAY, s => s, () => {}, e => { throw Error(e); });
  const tick = () => search.follow(store, field, .001, 1e6, .01, true, () => {}, false);
  const send = (i: number, value?: FarEntries) => ports[i]!.onmessage!({ data: { id: calls[i]!, more: !!value, value } });
  const counts = () => [-1, 1].map(side => store.list.filter(s => side * s.at[0] > 0).length);
  for (let depth = 0; depth < 2; depth++) {
    tick();
    expect(calls).toHaveLength(2);
    const left = depth, right = 1 - left;
    send(left, pickRows(neighbours(), [2 * depth]));
    send(left);
    await Promise.resolve();
    tick();
    expect(counts()).toEqual([depth, depth]);
    send(right, pickRows(neighbours(), [2 * depth + 1]));
    tick();
    expect(counts()).toEqual([depth, depth]);
    send(right);
    calls.length = 0;
    for (let i = 0; i < 10 && search.pending; i++) { await Promise.resolve(); tick(); }
    expect(counts()).toEqual([depth + 1, depth + 1]);
  }
  search.close();
  pool.close();
});

it('uses a shared frame allowance, discards a cancelled depth and publishes one version', () => {
  const e = neighbours(), store = new Found(at), flow = new SkyFlow(() => {});
  const next = () => publish(store, { parts: [e, e], eye }, () => {});
  let ms = 0;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => ms += .6);
  try {
    const stop = new AbortController();
    flow.enqueue(publish(store, { parts: [e, e], eye, stop: stop.signal }, () => { throw Error('Cancelled'); }));
    stop.abort();
    flow.enqueue(next());
    expect(flow.pending).toBe(true);
    expect(store.size).toBe(0);
    for (let i = 0; i < 10 && flow.pending; i++) flow.frame();
    expect(store.version).toBe(1);
    expect(store.size).toBe(4);
    expect(new Set(store.list.map(s => s.since)).size).toBe(1);
  } finally { clock.mockRestore(); }
});

it('decodes worker columns identically and keeps the grid exact after replacement and eviction', () => {
  const plain = new Found(at, () => 0), packed = new Found(at, () => 0);
  for (const e of [neighbours(), entries()]) {
    plain.add(e, eye);
    packed.add(prepareSky(e, at), eye);
    expect(packed.list).toEqual(plain.list);
    for (const here of [eye, [0, 0, -20], [0, 0, 514], [-65, 0, 2]] as Vec3[]) {
      const v: View = { width: 1920, height: 1080, focal: 2400, rotation: axes.flat(), axes, eye: here };
      const distances = packed.list.map(s => Math.hypot(...s.at.map((x, i) => x - here[i]!)));
      expect(packed.nearest(here)).toBeCloseTo(Math.min(...distances), 10);
      expect(sceneSizes(v, packed.nearby(here, 0, v.focal / 14), '', 14)).toEqual(sceneSizes(v, packed.list, '', 14));
    }
  }
  packed.retain(1, { ...field, magnitude: 15 });
  expect(packed.nearby(eye, 100)).toEqual(packed.list);
  expect(packed.nearest(eye)).toBeCloseTo(Math.hypot(...packed.list[0]!.at), 10);
});

it('keeps survey emission times over later companion and shipped rows in both formats', () => {
  let ms = 0;
  const store = new Found(at, () => ms), e = entries();
  e.eta.fill(TODAY.eta - 4);
  const parts = [prepareSky(pickRows(e, [0, 1]), at), pickRows(e, [2, 3])];
  const work = publish(store, { parts, eye }, () => {});
  while (!work.next().done) {
    expect(store.size).toBe(0);
    ms++;
  }
  const published = store.list;
  expect(published).toHaveLength(e.count);
  for (const row of published) expect(row).toMatchObject({ source: 'survey', eta: e.eta[0], since: ms });
  store.add(entries(), eye, undefined, 'companions');
  store.add(entries(), eye, undefined, { packedFrom: at });
  for (const row of published) expect(store.get(row.key)).toBe(row);
});

it('updates only changed slots when an earlier address arrives, and drops cleared markers', () => {
  const e = entries(), store = new Found(at), marks = new CatalogueMarks(), scene = new FlatScene();
  const flow = new SkyFlow(() => {}), sent: string[] = [];
  const transfer = new FlatTransfer(new FlatScene().marks, edit => {
    sent.push(...edit.keys);
    marks.stage(structuredClone(edit, { transfer: [edit.positions.buffer] }));
  });
  function draw() {
    const next = new FlatCatalogue(job => flow.enqueue(job), store.version, 'home', store.snapshot(), [], new Set(), eye, axes, 1);
    let action = transfer.choose(next);
    while (!action && flow.pending) { flow.frame(); action = transfer.choose(next); }
    expect(action).toBe('publish');
    marks.publish();
    scene.clear();
    marks.draw(scene, 0);
    return scene.marks.take();
  }
  store.add(pickRows(e, [1, 2]), eye);
  expect(draw()!.count).toBe(2);
  store.add(pickRows(e, [0]), eye);
  expect(draw()!.data.length).toBe(scene.marks.stride);
  expect(sent).toHaveLength(3);
  store.add(e, eye);
  expect(draw()!.data.length).toBe(scene.marks.stride);
  store.add(e, eye);
  expect(draw()).toBeUndefined();
  expect(sent).toHaveLength(4);
  store.retain(1, { ...field, magnitude: 20 });
  expect(draw()!.count).toBe(1);
  expect(scene.marks.floats[0]).toBe(Math.fround(store.list[0]!.at[0]));
});

it('preserves a narrower answer when the budget shrinks after the wider search', () => {
  const store = new Found(at), e = neighbours();
  e.rank.set([12, 13, 14, 15]);
  store.add(prepareSky(e, at), eye);
  store.answered({ ...field, half: .75, magnitude: 16 });
  const view = { ...field, magnitude: 16 };
  const work = publish(store, { parts: [], eye, limit: { capacity: 2, look: view, view } }, () => {});
  while (!work.next().done) expect(store.size).toBe(4);
  expect(store.size).toBe(2);
  expect(store.depth(eye, axis, field.half)).toBe(14);
  expect(store.depth(eye, axis, .75)).toBe(-Infinity);
});

it('unpacks the shipped sky on the catalogue worker and transfers the entry buffers', async () => {
  const { serve } = await import('../../src/universe/worker');
  const { packSky } = await import('../../src/universe/first-sky');
  const bytes = packSky({ from: at, looks: [], entries: entries() });
  vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => bytes.buffer }));
  try {
    const replies: FarEntries[] = [];
    const answer = serve((message, transfer) => {
      const { entries } = message.value as { entries: FarEntries };
      expect(transfer).toContain(entries.gpu);
      expect(transfer).toContain(entries.rank.buffer);
      replies.push(structuredClone(entries, { transfer }));
    });
    await answer({ id: 1, method: 'firstSky', args: [] });
    expect(replies[0]!.address).toEqual(entries().address);
  } finally { vi.unstubAllGlobals(); }
});

it('settles at the first excluded magnitude over the entire view when the list fills', async () => {
  const calls: Call[] = [], e = neighbours();
  e.rank.set([12, 13, 14, 15]);
  const pool = new Pool(1, () => {
    const post: Post = { onmessage: null, postMessage(m) {
      const call = m as Call;
      if (call.method !== 'stream') return;
      calls.push(call);
      queueMicrotask(() => {
        for (const i of [3, 1, 2, 0]) post.onmessage!({ data: { id: call.id, value: pickRows(e, [i]), more: true } });
        post.onmessage!({ data: { id: call.id } });
      });
    }};
    return post;
  });
  const store = new Found(at);
  store.answered({ ...field, magnitude: 15 });
  const search = new SkySearch(pool, { skyBudgetBytes: 2 * LIST_BYTES }, TODAY, undefined, () => {}, e => { throw Error(e); });
  search.detect(nmgyOfMagnitude(18));
  const tick = () => search.follow(store, field, .001, 1e6, .01, true, () => {}, false);
  tick();
  for (let i = 0; i < 20; i++) { await Promise.resolve(); tick(); }
  expect(calls).toHaveLength(1);
  expect(store.list.map(s => s.rank).sort()).toEqual([12, 13]);
  expect(search.status(store.size, false)).toMatchObject({ pending: false, reached: 'bytes', completeTo: 14 });
  expect(search.last).toMatchObject({ count: 2, magnitude: 14 });
  expect(store.depth(eye, axis, .6)).toBe(-Infinity);
  search.close();
  pool.close();
});

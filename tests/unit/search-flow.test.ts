import { searchWork, stepsPerFrame } from './search-work';
import { scheduler } from 'node:timers/promises';
import { expect, it } from 'vitest';
import { cameraFocalPx, defaultCamera } from '../../src/core/camera';
import { PRESETS } from '../../src/engine/config';
import { FlatTransfer } from '../../src/session/old-stage/transfer';
import { FlatScene } from '../../src/engine/flat-scene';
import type { ProceduralGalaxyParams } from '../../src/makers/galaxy/types';
import { CatalogueMarks } from '../../src/session/old-stage/catalogue';
import { ensureParamDefaults, makeDefaultObs } from '../../src/session/defaults';
import { HOME, Universe, type Host } from '../../src/session/universe';
import { FAR_MPC, type SkySearch } from '../../src/session/sky-search';
import { openCatalogue } from '../../src/universe/catalogue';
import { blank, slice } from '../../src/universe/entries';
import { TODAY } from '../../src/universe/now';
import type { Cone, FarEntries, GalaxyRecord } from '../../src/universe/interface';
import { type Call, type Post, join } from '../../src/universe/pool';
import { type Found, goalDepth } from '../../src/universe/found';
import { SKY_ROOM, sceneSizes, type View } from '../../src/universe/sky';
import { LIST_BYTES } from '../../src/universe/sky-budget';
import { prepareSky } from '../../src/universe/sky-batch';

const levels = [1000, 50000, 85000, 100000], count = 100000, batch = 50, repeats = 5;

async function visit(record: GalaxyRecord) {
  const camera = { ...defaultCamera(1920, 1080), mode: 'fly', fovYDeg: 25, flyPos: [0, 0, 12], flyQuat: [0, 0, 0, 1] };
  const host = { params: ensureParamDefaults(structuredClone(PRESETS.spiral) as ProceduralGalaxyParams),
    camera, obs: { ...makeDefaultObs(), redshiftZ: 0, enableDeepField: true, skyBudgetBytes: count * LIST_BYTES },
    renderer: { universe: null, bare: true, sceneState: () => 'shown' }, markDirty() {} } as unknown as Host;
  let id = 0;
  const post: Post = { onmessage: null, postMessage(m) {
    const c = m as Call;
    if (c.method === 'stream' || c.method === 'survey') { id = c.id; return; }
    if (c.method === 'open' || c.method === 'stop') return;
    const value = c.method === 'record' ? record : blank(0);
    queueMicrotask(() => post.onmessage!({ data: { id: c.id, value } }));
  }};
  const u = new Universe(host, () => post, 1);
  await u.open();
  const inner = u as unknown as { store: Found; view(): View; look(): Parameters<SkySearch['follow']>[1]; survey: SkySearch;
    galaxies(): unknown; share(): unknown; own(): unknown };
  const field = inner.look(), focal = cameraFocalPx(host.camera), pixels = camera.width * camera.height;
  const magnitude = goalDepth(1 / focal, pixels, Infinity, Math.floor(SKY_ROOM / LIST_BYTES));
  const cone: Cone = { etaNow: TODAY.eta, s: 1, origin: field.at, apex: field.at, axis: field.axis,
    cosHalf: Math.cos(field.half * 1.5), chi: [0, FAR_MPC], cut: { magnitude } };
  const receive = (value: FarEntries) => post.onmessage!({ data: { id, value, more: true } });
  const end = () => post.onmessage!({ data: { id } });
  return { u, inner, cone, receive, end, host };
}

async function sample() {
  const sky = openCatalogue({ seed: 1 }), record = await sky.record(HOME, TODAY.eta);
  const { cone, u } = await visit(record);
  u.close();
  let n = 0, tiles = 0;
  const parts: FarEntries[] = [];
  for (const e of sky.stream(cone)) {
    if (++tiles % 64 === 0) await scheduler.yield();
    if (!e.count) continue;
    parts.push(e);
    n += e.count;
    if (n >= count) break;
  }
  console.log('catalogue', cone, { tiles, answers: parts.length, rows: n });
  expect(n).toBeGreaterThanOrEqual(count);
  const e = join(parts, true);
  const replies = Array.from({ length: count / batch }, (_, i) => prepareSky(slice(e, i * batch, i * batch + batch), record.place));
  return { record, replies };
}

it('bounds page work across 2,000 real replies, including publication and the byte limit', async () => {
  const { record, replies } = await sample();
  const work = searchWork(), { measure } = work;
  let reference: Float64Array | undefined, chips: Uint32Array | undefined;
  for (let run = 0; run < repeats; run++) {
    const { u, inner, receive, end, host } = await visit(record);
    const marks = new CatalogueMarks(), worker = new FlatScene(), page = new FlatScene();
    let posted = 0, applied = 0, largest = 0;
    const transfer = new FlatTransfer(page.marks, edit => {
      posted += edit.keys.length;
      largest = Math.max(largest, edit.keys.length + edit.removed.length);
      marks.stage(structuredClone(edit, { transfer: [edit.positions.buffer] }));
    });
    work.watch(inner.survey.flow);
    const { store } = inner, view = inner.view();
    const fullScan = () => { throw Error('Use the grid and changed positions during flight'); };
    inner.galaxies = inner.share = fullScan;
    Object.defineProperty(store, 'list', { get: fullScan });
    const own = inner.own.bind(u), follow = inner.survey.follow.bind(inner.survey);
    inner.own = () => measure('own', own);
    inner.survey.follow = (...args) => measure('follow', () => follow(...args));
    let got = 0;
    for (const size of levels) {
      const tick = () => {
        const processing = inner.survey.flow.pending;
        measure(processing ? 'drain' : 'tick', () => u.tick(.01));
        measure('nearest', () => store.nearest(view.eye));
        measure('sizes', () => sceneSizes(view, store.nearby(view.eye, 0, view.focal / 14), u.stage.key, 14));
        const action = measure('flat', () => transfer.choose(u.flatRows()));
        if (action === 'publish') {
          marks.publish();
          worker.clear();
          marks.draw(worker, 0);
          const edit = worker.marks.take();
          if (edit) {
            applied += edit.data.length / page.marks.stride;
            page.marks.apply(edit);
          }
        }
      };
      u.watch = { magnitude: replies[size / batch - 1]!.rank[batch - 1], survey() {} };
      tick();
      const previous = store.size;
      for (let i = got; i < size / batch; i++) {
        const part = run % 2 ? replies[size / batch - 1 - (i - got)]! : replies[i]!;
        measure('reply', () => receive(part));
        tick();
        if (store.size !== previous) throw Error('Keep the previous depth until every worker has finished');
      }
      got = size / batch;
      measure('end', end);
      await scheduler.yield();
      for (let frame = 0; frame < 10000; frame++) {
        tick();
        if (!inner.survey.flow.pending && marks.count === size - Number(!!store.get(u.stage.key))) break;
        if (frame % 8 === 0) await scheduler.yield();
      }
      expect(inner.survey.flow.pending).toBe(false);
      expect(store.size).toBe(size);
      expect(page.marks.count).toBe(size - Number(!!store.get(u.stage.key)));
      expect(u.trouble).toBe('');
      expect(posted).toBe(page.marks.count);
      expect(applied).toBe(posted);
      // source: sky-answer inserts eight rows per step. FlatCatalogue checks at most 128 changes per edit.
      expect(work.peak.insert).toBe(8);
      expect(largest).toBeLessThanOrEqual(128);
      expect(work.peaks.get('reply')).toBe(0);
      expect(work.peaks.get('end')).toBe(0);
      // source: the nearest query in these four catalogue views reads at most six positions.
      expect(work.peaks.get('nearest')).toBeLessThanOrEqual(6);
    }
    expect(got).toBe(2000);
    const words = page.marks.words.subarray(0, page.marks.count * page.marks.stride);
    if (!chips) chips = words.slice();
    else expect(Buffer.from(words.buffer, 0, words.byteLength).equals(Buffer.from(chips.buffer))).toBe(true);
    const flat = u.flatCatalogue();
    if (!reference) reference = flat;
    else expect(Buffer.from(flat.buffer, 0, flat.byteLength).equals(Buffer.from(reference.buffer, 0, reference.byteLength))).toBe(true);
    expect(work.added).toBe((run + 1) * count);
    const subset = store.fork(), capacity = Math.floor(SKY_ROOM / LIST_BYTES);
    const look = { ...inner.look(), magnitude: u.goal };
    const retain = subset.reduce(capacity, [look], true);
    const before = work.removed;
    inner.survey.flow.enqueue(retain);
    let frames = 0;
    while (inner.survey.flow.pending) {
      measure('retain', () => inner.survey.flow.frame());
      if (++frames % 8 === 0) await scheduler.yield();
    }
    expect(work.removed - before).toBe(count - capacity);
    expect(subset.size).toBe(capacity);
    expect(store.size).toBe(count);
    expect(Number.isFinite(subset.depth(look.eye, look.axis, look.half))).toBe(true);
    host.obs.skyBudgetBytes = SKY_ROOM;
    const retained = work.removed;
    do {
      measure('limit', () => u.tick(.01));
      if (++frames % 8 === 0) await scheduler.yield();
    } while (inner.survey.flow.pending);
    expect(work.removed - retained).toBe(count - store.size);
    expect(store.size).toBeLessThanOrEqual(capacity);
    expect(Number.isFinite(store.depth(look.eye, look.axis, look.half))).toBe(true);
    u.close();
    await scheduler.yield();
  }
  const { peak, peaks } = work;
  // source: each changed position reads the previous vector and up to three new coordinates.
  const perStep = 4 * 128;
  expect(peak.step).toBeLessThanOrEqual(perStep);
  expect(peak.remove).toBe(1);
  expect(peak.frame).toBeLessThanOrEqual(stepsPerFrame);
  // source: the largest local grid query in these four views reads 813 positions.
  const local = 813;
  for (const name of ['tick', 'own', 'sizes']) expect(peaks.get(name), name).toBeLessThanOrEqual(local);
  for (const name of ['follow', 'drain', 'flat']) expect(peaks.get(name), name).toBeLessThanOrEqual(local + stepsPerFrame * perStep);
  // source: makeRoom reads three coordinates twice per candidate. Limiting also checks the local grid.
  expect(peaks.get('retain')).toBeLessThanOrEqual(stepsPerFrame * 6);
  expect(peaks.get('limit')).toBeLessThanOrEqual(local + stepsPerFrame * 6);
}, 600000);

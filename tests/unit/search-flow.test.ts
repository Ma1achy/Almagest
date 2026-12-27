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
  const table = new Map<number, Record<string, number[][]>>();
  let reference: Float64Array | undefined, chips: Uint32Array | undefined;
  for (let run = 0; run < repeats; run++) {
    const { u, inner, receive, end, host } = await visit(record);
    const marks = new CatalogueMarks(), worker = new FlatScene(), page = new FlatScene();
    const transfer = new FlatTransfer(page.marks, edit => marks.stage(structuredClone(edit, { transfer: [edit.positions.buffer] })));
    const { store } = inner, view = inner.view();
    const fullScan = () => { throw Error('Use the grid and changed positions during flight'); };
    inner.galaxies = inner.share = fullScan;
    Object.defineProperty(store, 'list', { get: fullScan });
    const own = inner.own.bind(u), enqueue = inner.survey.flow.enqueue.bind(inner.survey.flow);
    const follow = inner.survey.follow.bind(inner.survey);
    let got = 0;
    for (const size of levels) {
      const times: Record<string, number[][]> = table.get(size) ?? {};
      table.set(size, times);
      const time = <T>(key: string, action: () => T) => {
        const t = performance.now(), result = action();
        ((times[key] ??= [])[run] ??= []).push(performance.now() - t);
        return result;
      };
      inner.own = () => time('own', own);
      inner.survey.follow = (...args) => time('follow', () => follow(...args));
      inner.survey.flow.enqueue = (...args) => time('enqueue', () => enqueue(...args));
      const tick = () => {
        const processing = inner.survey.flow.pending;
        time(processing ? 'drain' : 'tick', () => u.tick(.01));
        time('nearest', () => store.nearest(view.eye));
        time('sizes', () => sceneSizes(view, store.nearby(view.eye, 0, view.focal / 14), u.stage.key, 14));
        const action = time('flat', () => transfer.choose(u.flatRows()));
        if (action === 'publish') {
          marks.publish();
          worker.clear();
          marks.draw(worker, 0);
          const edit = worker.marks.take();
          if (edit) time('apply', () => page.marks.apply(edit));
        }
      };
      u.watch = { magnitude: replies[size / batch - 1]!.rank[batch - 1], survey() {} };
      tick();
      const previous = store.size;
      for (let i = got; i < size / batch; i++) {
        const part = run % 2 ? replies[size / batch - 1 - (i - got)]! : replies[i]!;
        time('reply', () => receive(part));
        tick();
        if (store.size !== previous) throw Error('Keep the previous depth until every worker has finished');
      }
      got = size / batch;
      time('end', end);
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
    }
    expect(got).toBe(2000);
    const words = page.marks.words.subarray(0, page.marks.count * page.marks.stride);
    if (!chips) chips = words.slice();
    else expect(Buffer.from(words.buffer, 0, words.byteLength).equals(Buffer.from(chips.buffer))).toBe(true);
    const flat = u.flatCatalogue();
    if (!reference) reference = flat;
    else expect(Buffer.from(flat.buffer, 0, flat.byteLength).equals(Buffer.from(reference.buffer, 0, reference.byteLength))).toBe(true);
    const overflow = table.get(count)!;
    const subset = store.fork(), capacity = Math.floor(SKY_ROOM / LIST_BYTES);
    const look = { ...inner.look(), magnitude: u.goal };
    const retain = subset.reduce(capacity, [look], true);
    inner.survey.flow.enqueue(retain);
    while (inner.survey.flow.pending) {
      const t = performance.now();
      inner.survey.flow.frame();
      const samples = (overflow.retain ??= [])[run] ??= [];
      samples.push(performance.now() - t);
      if (samples.length % 8 === 0) await scheduler.yield();
    }
    expect(subset.size).toBe(capacity);
    expect(store.size).toBe(count);
    expect(Number.isFinite(subset.depth(look.eye, look.axis, look.half))).toBe(true);
    host.obs.skyBudgetBytes = SKY_ROOM;
    do {
      const t = performance.now();
      u.tick(.01);
      const limits = (overflow.limit ??= [])[run] ??= [];
      limits.push(performance.now() - t);
      if (limits.length % 8 === 0) await scheduler.yield();
    } while (inner.survey.flow.pending);
    expect(store.size).toBeLessThanOrEqual(capacity);
    expect(Number.isFinite(store.depth(look.eye, look.axis, look.half))).toBe(true);
    u.close();
    await scheduler.yield();
  }
  const means = new Map<string, number[]>();
  for (const [size, times] of table) {
    const costs = Object.entries(times).map(([task, runs]) => {
      const samples = runs.flat();
      const mean = runs.reduce((sum, r) => sum + r.reduce((total, x) => total + x, 0) / r.length, 0) / repeats;
      const slowest = samples.reduce((a, b) => Math.max(a, b), 0);
      const bySize = means.get(task) ?? [];
      means.set(task, [...bySize, mean]);
      return { task, samples: samples.length, mean, slowest };
    });
    console.log(size, JSON.stringify(costs));
  }
  for (const [task, costs] of means) expect(Math.max(...costs), task).toBeLessThan(2);
  for (const name of ['reply', 'tick', 'sizes', 'nearest', 'flat']) {
    const costs = means.get(name)!;
    expect(Math.max(...costs), name).toBeLessThan(1);
  }
}, 600000);

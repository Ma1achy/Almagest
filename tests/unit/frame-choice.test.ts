import { DustVolume } from '../../src/engine/volume/dust-volume';
import { VtHost } from '../../src/engine/volume/host';
import { zodiTable, ZODI_ROWS } from '../../src/engine/body/zodiac';
import { PassGraph, type TimedContext } from '../../src/engine/gpu/pass-graph';
import { SunviewLayer } from '../../src/engine/body/sunview';
import { lampsOf } from '../../src/engine/surface/lamps';
import { mistsOf } from '../../src/engine/surface/mist';
import { ItemIndex, type Seen } from '../../src/engine/items';
import { Jobs, jobKey } from '../../src/engine/jobs';
import { Placer, placing, type NearGround } from '../../src/engine/place';
import type { AnyKind } from '../../src/engine/kind';
import { NearGroups } from '../../src/makers/galaxy/subsystems/near-groups';
import { NearRows } from '../../src/makers/galaxy/subsystems/near-limit';
import { NearWord } from '../../src/makers/galaxy/subsystems/near-view';
import { Word, RADIATIVE_SPLAT_3D_FLOATS as STRIDE } from '../../src/makers/galaxy/types';
import { LivingClouds, type CloudView } from '../../src/kinds/planet/living/clouds';
import type { LivingStore } from '../../src/kinds/planet/living/living';
import { WORLDS } from '../../src/kinds/planet/living/record';
import type { Globe } from '../../src/kinds/planet/living/globe';
import { afterEach, expect, it, vi } from 'vitest';
import { BodyStart } from '../../src/engine/body/start';
import { BodyTraces } from '../../src/engine/body/traces';
import { readyFor } from '../../src/engine/body/parts';
import type { PartLayer, TracePart } from '../../src/engine/body/trace-part.gpu';
import { BodyPass } from '../../src/engine/body/pass';
import { AU_M, fedHole, twoSuns, type BodyScene } from '../../src/engine/body/scene';
import { droppedLine, holdFrame } from '../../src/engine/contents';
import { placed, systemFrame } from '../../src/engine/body/system';
import { pick } from '../../src/engine/choose';
import { Visible } from '../../src/engine/surface/visible';
import { mapSizes, Places } from '../../src/engine/visible';
import { PART_CORNERS, MOST_CORNERS } from '../../src/engine/surface/draws';
import type { Draw } from '../../src/engine/surface/draw';
import { bookOf, showBook, type RingBook } from '../../src/kinds/ring/book';
import { halves, ringLevels, LOOK } from '../../src/kinds/ring/table';
import { template } from '../../src/kinds/template';
import { shellMaps, SHELL_SIZES } from '../../src/kinds/remnant/maps.gpu';
import { makeSystem } from '../../src/universe/systems/make';
import { sceneFrame } from '../../src/universe/scene-frames';
import { BANDS, device, host, later, stage } from './engine/stage';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function ground(frame: string, distanceM: number): NearGround {
  return { frame, body: frame, seed: 1, radiusM: 1000, gravity: 1, eyeM: [distanceM, 0, 0] };
}

function placedKind(layers: number) {
  return { ...template, reachM: () => 1, place: {
    layers: Array.from({ length: layers }, () => ({ cellM: 5000, reachM: 5000 })), items: () => [],
  } } as AnyKind;
}

it('holds first placements until the cells answer, including a refusal, with no arrival fade', async () => {
  const index = new ItemIndex(), p = new Placer(index), kinds = [placedKind(2)], failed = vi.fn();
  let calls = 0;
  const jobs = new Jobs({ size: 2, stop() {}, async run() {
    if (calls++) throw new Error('bad cell');
    return { items: [{ n: 1 }] };
  } }, failed);
  const update = () => p.update(kinds, [ground('world', 1001)], () => ({}), () => jobs, placing(kinds), 12, 400);
  update();
  expect(p.holding).toBe(true);
  await later();
  update();
  expect(p.holding).toBe(false);
  expect(failed).toHaveBeenCalledOnce();
  expect([...index.all()].map(e => e.came)).toEqual([-Infinity]);
  expect([...index.all()].map(e => e.groundSeed)).toEqual([ground('world', 1001).seed]);
});

it('keeps the larger ground cells under pressure and lets a near tie change places only after zooming in', () => {
  const index = new ItemIndex(), p = new Placer(index), kind = placedKind(1501);
  const jobs = new Jobs({ size: 1, stop() {}, async run() { throw new Error('unexpected job'); } });
  // Every cell that is asked for has come by the next look.
  const asked = new Set<string>();
  vi.spyOn(jobs, 'ask').mockImplementation((source, job, data) => { const key = jobKey(source, job, data); asked.add(key); return key; });
  vi.spyOn(jobs, 'take').mockImplementation(() => asked.size ? [...asked].map(key => { asked.delete(key); return { key, made: { items: [] } as never }; }) : []);
  const update = (aM: number, bM: number, focalPx: number) => {
    for (let look = 0; look < 2; look++) p.update([kind], [ground('a', aM), ground('b', bM)], () => ({}), () => jobs, placing([kind]), 12, focalPx);
  };
  const full = (frame: string) => kind.place!.layers.every((_, layer) => p.filled(kind, layer, frame).length === 1);
  update(5000, 1001, 400);
  expect(p.omitted).toBe(2);
  expect(full('b')).toBe(true);
  update(3900, 4000, 20);
  expect(full('b')).toBe(true);
  update(3900, 4000, 100);
  expect(full('a')).toBe(true);
  expect(full('b')).toBe(false);
});

it('keeps the last requested scene when the first system is still being prepared', async () => {
  const start = new BodyStart(), first = twoSuns(), last = fedHole();
  const shown: (BodyScene | null)[] = [];
  const pass = { prepare: vi.fn(async () => {}) } as unknown as BodyPass;
  const ask = (s: BodyScene | null) => start.prepare(pass, s, b => shown.push(b), () => {});
  ask(first); ask(last);
  expect(start.holding).toBe(true);
  await start.pending;
  expect(pass.prepare).toHaveBeenCalledTimes(1);
  expect(shown).toEqual([last]);
  ask(last); ask(null); await start.pending;
  expect(shown).toEqual([last, null]);
});

it('holds a compatible trace in either completion order and keeps cut markers with their layer', () => {
  const [rings, forms, sun, small] = ['rings', 'ringforms', 'sun', 'small'].map(id => ({ id, at: {}, module: '' })) as [TracePart, TracePart, TracePart, TracePart];
  for (const keys of [['small+sun', 'rings+ringforms'], ['rings+ringforms', 'small+sun']]) {
    expect(readyFor([rings, forms, sun, small], k => keys.includes(k), keys, [rings, forms])).toEqual([rings, forms]);
  }
  expect(readyFor([rings, forms], k => k === 'rings', ['rings'], [rings])).toEqual([]);
});

it('retries a refused set only after its request changes, even on return to the first system', async () => {
  const { dev } = device(), ask = vi.spyOn(dev, 'createComputePipelineAsync').mockRejectedValueOnce(new Error('bad binding'));
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const traces = new BodyTraces(dev, () => '', () => {});
  const parts = [{ id: 'rings', at: {}, module: '' }];
  traces.ask('a', parts); await traces.whole();
  traces.ask('a', parts); expect(ask).toHaveBeenCalledTimes(1);
  expect(log.mock.calls[0]![1]).toMatchObject({ message: expect.stringContaining('bad binding') });
  traces.ask('b', []); traces.ask('a', parts); await traces.whole();
  expect(traces.sets.has('rings')).toBe(true);
});

it('recovers a refused surface kind after its record changes and counts one mesh once', async () => {
  const s = stage(4), t = host(s);
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(t.dev, 'createRenderPipelineAsync').mockRejectedValueOnce(new Error('test refusal'));
  t.things.put(s.cell, template, [s.ball(1)]);
  t.write(); expect(t.h.holding).toBe(true); await later();
  t.write(); await later(); t.write();
  expect(error.mock.calls[0]![1]).toMatchObject({ message: expect.stringContaining('test refusal') });
  expect(t.h.holding).toBe(false); expect(t.h.on).toBe(false);
  t.things.put(s.cell, template, [s.ball(2)]);
  t.write(); expect(t.h.holding).toBe(true);
  await later(); t.write();
  expect(t.h.on).toBe(true); expect(t.h.visible.submitted).toBe(false); t.h.encode(t.enc);
  expect(t.h.visible.submitted).toBe(true);
  expect(t.h.visible.counts[template.id]).toBe(1);
});

it('holds the first frame that asks for glass reflections', async () => {
  const s = stage(4), t = host(s);
  const glass = { ...template, gpu: { ...template.gpu, sky: true, panes: true } } as typeof template;
  t.things.put(s.cell, glass, [s.ball(0)]);
  t.write(); await later();
  t.write(); expect(t.made).toContain('panes noted'); expect(t.h.holding).toBe(true);
  await later(); t.write(); expect(t.h.holding).toBe(false);
});

it('keeps a coarse sheet on demotion and never gives a new sphere its namesake’s shadow', () => {
  const values = new Float32Array(8 * LOOK).map((_, i) => Math.floor(i / LOOK));
  const row = ringLevels(halves(values, 8, LOOK), 2);
  expect([row[0], row[LOOK], row[2 * LOOK]]).toEqual([1.5, 5.5, 3.5]);
  const a = twoSuns().spheres[2]!, b = twoSuns().spheres[2]!, book = {} as RingBook;
  showBook(a, book); expect(bookOf(a)).toBe(book); expect(bookOf(b)).toBeUndefined();
  showBook(a, null); expect(bookOf(a)).toBeUndefined();
});

it('holds a first mist until the next trace request', () => {
  const { dev } = device(), pass = new BodyPass(dev);
  Object.assign(dev, { createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }) });
  pass.without = id => id !== 'mist';
  const s = stage(4);
  pass.scene = s.scene;
  pass.size(s.camera.width, s.camera.height);
  pass.write(s.camera, s.frames, 1, 1, BANDS);
  expect(pass.holding).toBe(false);
  const drops = new Float32Array(28); drops[0] = 1;
  pass.mist(drops);
  expect(pass.holding).toBe(true);
  expect(pass.overhead.within).toBe(true);
  pass.scene = null;
  pass.write(s.camera, s.frames, 1, 1, BANDS);
  expect(pass.overhead).toEqual({ within: false, outshone: false });
  expect(pass.drops).toBeNull();
  expect(pass.contents).toBeUndefined();
});

it('uses angular radius for a crowded system and reports the dropped balls', () => {
  const system = makeSystem({ seed: 5, mass: 1, age: 4.6, metals: 0 });
  const frame = systemFrame(system, sceneFrame(1), [0, 0, 0]), eye: [number, number, number] = [1e11, 2e10, 3e10];
  const full = placed(system, frame, 0n, eye, 32);
  const limited = placed(system, frame, 0n, eye, 4, undefined, { focalPx: 500, before: [] });
  const worlds = full.spheres.filter(b => b.albedo !== undefined);
  const size = (b: typeof worlds[number]) => (b.ring?.outer ?? b.radiusM) / Math.hypot(...b.position.map((x, i) => x - eye[i]!));
  const nearest = limited.spheres.find(s => s.albedo !== undefined)!;
  const others = worlds.filter(s => s.id !== nearest.id).sort((a, b) => size(b) - size(a));
  const ids = limited.spheres.filter(s => s.albedo !== undefined).slice(1).map(s => s.id);
  expect(ids.sort()).toEqual(others.slice(0, ids.length).map(s => s.id).sort());
  expect(limited.omittedBalls).toBeGreaterThan(0);
  expect(droppedLine({ parts: [], counts: {}, dropped: { balls: limited.omittedBalls! }, radiusPx: {} })).toContain('balls ' + limited.omittedBalls);
});

it('gives every world its ground and its air, however many are as near', () => {
  const system = makeSystem({ seed: 5, mass: 1, age: 4.6, metals: 0 });
  const rock = system.bodies.find(b => b.kind !== 'star' && b.orbit)!;
  const suns = system.bodies.filter(b => b.kind === 'star');
  const frame = systemFrame(system, sceneFrame(1), [0, 0, 0]);
  const centre = placed(system, frame, 0n, null, 32).spheres.find(b => b.id === rock.id)!.position;
  const eye: [number, number, number] = [centre[0] + 1e8, centre[1], centre[2]];
  const rocks = [10, 9.9, 9].map((size, i) => ({ ...rock, make: 'rock' as const, id: 'rock' + i, air: 1000, radius: size * 1e5, ring: undefined }));
  const scene = placed({ ...system, bodies: [...suns, ...rocks] }, frame, 0n, eye, 16, undefined, { focalPx: 1000, before: [] });
  expect(scene).toMatchObject({ omittedGrounds: 0, omittedAir: 0 });
  for (const field of ['air', 'land'] as const) {
    expect(scene.spheres.filter(s => s[field]).map(s => s.id).sort()).toEqual(['rock0', 'rock1', 'rock2']);
  }
});

it('shares one level budget across shadows and meshes and keeps incumbents within half a pixel', () => {
  const draw = (mesh: number, radiusPx: number) => ({ mesh, level: 0, seen: { originM: 100, at: [0, 0, -100], entry: { key: String(mesh), kind: {}, reachM: radiusPx } } }) as unknown as Draw;
  const v = new Visible(), camera = { width: 200, height: 200 };
  for (const [radius, kept] of [[9, 1], [10.4, 1], [10.6, 2]] as const) {
    const a = draw(1, 10), b = draw(2, radius), eye = [b, a], sun = [a, b];
    v.fit(eye, [sun], 100, 1);
    expect([eye[0]!.mesh, sun[0]!.mesh, v.dropped.meshes]).toEqual([kept, kept, 1]);
    expect(pick([a.seen, b.seen], camera, 100, 1, new Set(['1'])).items[0]!.entry.key).toBe(String(kept));
  }
});

it('keeps a remnant map when a competitor moves less than half a pixel at capacity', () => {
  const n = SHELL_SIZES.reduce((s, x) => s + x.count, 0);
  const radii = Array<number>(n).fill(100);
  const first = shellMaps(radii, () => 0).want;
  const compete = (px: number) => shellMaps([...radii, px], i => first.get(i) ?? 0).want.has(n);
  expect(compete(100.4)).toBe(false);
  expect(compete(100.6)).toBe(true);
});

it('holds each region map size across a tie and keeps the last coarse map below its entry threshold', () => {
  const sizes = [{ n: 128, px: 20, count: 1 }, { n: 64, px: 3, count: 1 }];
  const pick = (radii: number[]) => mapSizes(sizes, [0, 1, 2], i => ({
    key: String(i), radiusPx: radii[i]!, held: [128, 64, 0][i]!,
  }));
  const tie = pick([21, 21.2, 21.3]);
  expect([...tie.want]).toEqual([[0, 128], [1, 64]]);
  expect(tie.omitted).toBe(1);
  expect([...pick([21, 21.2, 22]).want]).toEqual([[2, 128], [1, 64]]);
  expect([...pick([21, 2.9, 3.1]).want]).toEqual([[0, 128], [1, 64]]);
});

it('keeps equal mist patches visible at capacity and reports their count', () => {
  const seen = (key: string, radius: number) => ({ at: [0, 0, -100], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    entry: { key, item: {}, kind: { mist: () => [{ is: 'even', half: [radius, radius, radius], at: [0, 0, 0] }],
      lamps: () => [{ p: [0, 0, 0], r: radius, i: [1, 1, 1] }] } } }) as unknown as Seen;
  const v = new Visible(), a = seen('a', 1), b = seen('b', 1);
  const patches = mistsOf([a, b], 1, v.mist, 100);
  expect(patches[0]!.held).toBe(1);
  expect(mistsOf([seen('b', 1.25), a], 1, v.mist, 100)[0]!.seen).toBe(a);
  expect(lampsOf([a, b], 1, v.lamps, 100)[0]!.r2).toBe(1);
  expect(lampsOf([seen('b', 1.25), a], 1, v.lamps, 100)[0]!.r2).toBe(1);
  expect(lampsOf([a, seen('b', 2)], 1, v.lamps, 100)[0]!.r2).toBe(4);
  expect(v.omitted).toMatchObject({ lamps: 1, mist: 1 });
});

it('keeps the brightest apparent stars across field and group rows, with a margin at the limit', () => {
  const previous = new Set<number>();
  function list(challenger: number) {
    const rows = new NearRows(2, previous, [0, 0, 0], d => d ** 2);
    const star = (id: number, distance: number, light: number, fraction = 1) => {
      const record = new Float32Array(STRIDE), words = new Uint32Array(record.buffer);
      record[0] = distance;
      words[Word.seed_id] = id;
      rows.put(words, 0, light, fraction);
    };
    star(1, 4, 8);
    star(2, 1, 1);
    rows.startField();
    star(3, 1, challenger);
    star(4, 1, 10, .01);
    star(5, 1, 4, .5);
    const { records, count, omitted } = rows.finish();
    const words = new Uint32Array(records.buffer);
    expect({ count, omitted }).toEqual({ count: 2, omitted: 3 });
    expect(records[STRIDE + NearWord.lum1e6LsunR]).toBe(4);
    expect(records[STRIDE + NearWord.fraction]).toBe(.5);
    expect(rows.lost).toBeCloseTo(8.1 + (rows.older === 2 ? 1 : challenger));
    return [words[Word.seed_id], words[STRIDE + Word.seed_id], rows.older];
  }
  expect(list(.9)).toEqual([2, 5, 1]);
  expect(list(1.01)).toEqual([2, 5, 1]);
  expect(list(1.1)).toEqual([3, 5, 2]);
});

it('marks another near-star cone as new even at the same distance and count', () => {
  const groups = new NearGroups();
  const eye = [0, 0, 0], view = { eye, ahead: [1, 0, 0], limit: 11, half: .03 };
  const deliver = (ahead: number[]) => {
    Object.assign(groups, { input: { reach: 1 }, fresh: { view: { ...view, ahead, half: .09 }, count: 1, records: new Float32Array(16), limit: 11 } });
    groups.update({ ...view, ahead }, false);
    return groups.key;
  };
  const first = deliver(view.ahead);
  expect(first).not.toBe('');
  expect(deliver([0, 0, 1])).not.toBe(first);
});

it('releases failed cloud pages, retries a changed view and forgets the last planet', async () => {
  const ask = vi.fn().mockRejectedValue(new Error('no pages'));
  const clouds = new LivingClouds(device().dev, { ask } as unknown as LivingStore, () => {});
  const view: CloudView = { at: [1, 0, 0], altKm: 20, right: [0, 1, 0], up: [0, 0, 1], fwd: [-1, 0, 0], focalPx: 100, width: 100, height: 70, sun: [0, 1, 0], hours: 0 };
  const update = async (globe: Globe) => {
    clouds.update(WORLDS.wet, globe, 6.2e6, view, () => new Float32Array(), '', [0, 0, 0]);
    await Promise.resolve(); await Promise.resolve();
  };
  const planet = {} as Globe;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await update(planet); expect(clouds.settling).toBe(false);
  await update(planet); expect(ask).toHaveBeenCalledTimes(1);
  view.hours = 24; await update(planet); expect(ask).toHaveBeenCalledTimes(2);
  await update({} as Globe); expect(ask).toHaveBeenCalledTimes(3);
});

it('does not announce a sky shadow while its shader is unavailable', async () => {
  const { dev } = device(), s = stage(4);
  const layer = new SunviewLayer(dev, () => '', () => {});
  layer.write(s.frame, BANDS, s.scene, s);
  expect(layer.holding).toBe(true); expect(layer.count).toBe(0);
  await later();
  layer.write(s.frame, BANDS, s.scene, s);
  expect(layer.holding).toBe(false); expect(layer.count).toBeGreaterThan(0);
});

it('ends the held frame before the display, even if its last pass is off', () => {
  const passes = ['body-trace', 'items', 'display'].map(name => ({
    name, enabled: () => name !== 'items', reads: [], writes: [], encode() {}, without: 'none' as const,
  }));
  const graph = new PassGraph('held', {}, passes, {});
  expect(graph.plan({} as TimedContext, 'items')).toEqual(['body-trace']);
});

it('drops the smallest run before recording the shadow and eye commands', () => {
  const visible = new Visible(), cut = vi.fn();
  const draw = (mesh: number, reachM: number) => ({ mesh, corners: PART_CORNERS, count: 1, first: 0,
    seen: { originM: 100, entry: { key: String(mesh), reachM } } }) as unknown as Draw;
  const all = Array.from({ length: MOST_CORNERS / PART_CORNERS }, (_, i) => draw(i, 10));
  const frame = (r: number) => visible.limit(100, cut)([draw(20, r), ...all]);
  expect(frame(1)).toEqual(all);
  expect(frame(10.25)).toEqual(all);
  expect(frame(11)[0]!.mesh).toBe(20);
  expect(cut).toHaveBeenCalledTimes(3);
});

it('keeps the working optional trace when adding another layer fails', async () => {
  const { dev } = device(), t = new BodyTraces(dev, () => '', () => {});
  const layers = ['sun', 'zodiac', 'mist'].map(id => ({ part: { id, at: {}, module: '' } })) as PartLayer[];
  const parts = layers.map(l => l.part);
  t.ask('scene', parts.slice(0, 2)); await t.whole();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(dev, 'createComputePipelineAsync').mockRejectedValueOnce(new Error('too many bindings'));
  t.ask('scene', parts); await t.whole(); t.ask('scene', parts);
  expect(t.choose(layers, [])).toEqual(layers.slice(0, 2));
  const fresh = new BodyTraces(dev, () => '', () => {});
  vi.mocked(dev.createComputePipelineAsync).mockRejectedValueOnce(new Error('too many bindings'));
  fresh.ask('scene', parts); await fresh.whole(); fresh.ask('scene', parts);
  expect(fresh.holding).toBe(true);
  await fresh.whole();
  expect(fresh.choose(layers, [])).toEqual(layers.slice(0, 2));
});

it('waits on the first list of stars, then wakes the renderer for the worker answer', () => {
  const ready = vi.fn(), groups = new NearGroups(undefined, undefined, 0, ready);
  Object.assign(groups, { input: { reach: 1 } });
  let deliver!: (data: unknown) => void;
  class Stand {
    onmessage!: (e: { data: unknown }) => void;
    constructor() { deliver = data => this.onmessage({ data }); }
    postMessage() {}
    terminate() {}
  }
  vi.stubGlobal('Worker', Stand);
  const view = { eye: [0, 0, 0], ahead: [1, 0, 0], limit: 11, half: .03 };
  groups.update(view, false);
  expect(groups.holding).toBe(true);
  deliver({ count: 1, records: new Float32Array(16), limit: 11, deep: 11, omitted: 2 });
  expect(ready).toHaveBeenCalledTimes(1);
  groups.update(view, false); expect(groups.holding).toBe(false); expect(groups.omitted).toBe(2);
  groups.destroy();
});

it('holds a catalogue swap that removed clusters and releases it after refusal', async () => {
  const onReady = vi.fn();
  const tree = Object.assign(Object.create(VtHost.prototype), {
    scene: { key: 'old', records: new Float32Array(1), fixed: [], prims: [] }, building: 'old',
    onReady, build: async () => { throw new Error('no table'); },
  }) as VtHost;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const held = () => holdFrame({ holding: false } as BodyPass, undefined, undefined, undefined, { enabled: true, vt: tree } as DustVolume);
  tree.setScene({ key: 'new', catalogue: { splats: new Float32Array(1), count: 1 } } as Parameters<VtHost['setScene']>[0]);
  expect(held()).toBe(true);
  await tree.whenBuilt();
  expect(onReady).toHaveBeenCalledOnce();
  expect(tree.trouble).toContain('no table'); expect(held()).toBe(false);
});

it('keeps larger zodiac clouds and switches only past a half pixel', () => {
  const { scene, frame } = stage(1), places = new Places();
  const star = scene.spheres[0]!;
  scene.spheres = [star]; star.temperatureK = 5772; star.radiusM = 6.957e8;
  scene.dust = [1, 2, 3, 4, 5].map(level => ({ level, star: star.id, pole: [0, 0, 1], outer: level, centre: [level, 0, 0] }));
  const kept = (sizePx: number) => {
    const table = zodiTable(scene, frame, BANDS, v => v, p => {
      const radiusPx = p[0] === 5 ? sizePx : p[0] * 10;
      return [frame.focal * p[0] * AU_M / 1e3 / radiusPx, 0, 0];
    }, places);
    return Array.from({ length: 4 }, (_, k) => table[7 + 4 * k * ZODI_ROWS]!);
  };
  expect(kept(9)).toEqual([4, 3, 2, 1]);
  expect(kept(10.4)).toEqual([4, 3, 2, 1]);
  expect(kept(11)).toEqual([4, 3, 2, 5]);
  expect(places.dropped).toBe(1);
});

it('keys both stored skies on the shown catalogue and cone, independently of a pending tree', () => {
  const dust = Object.assign(Object.create(DustVolume.prototype), {
    obsNow: new Float32Array(80), vt: { sceneKey: 'last' }, pendingScene: { key: 'next' },
    nearKey: 'cone', tileReady: true,
  });
  const last = dust.dustKey();
  dust.nearKey = 'turn';
  const turned = dust.dustKey();
  expect(turned).not.toBe(last);
  dust.vt.sceneKey = 'next';
  expect(dust.dustKey()).not.toBe(turned);
  const same = dust.dustKey();
  dust.vt.version = 'another refinement';
  expect(dust.dustKey()).toBe(same);
});

it('counts a remnant with no detailed map separately from the maps in use', () => {
  const tree = Object.assign(Object.create(VtHost.prototype), {
    scene: { content: [{}], hii: { regions: [{ row: 1, share: 1 }, { row: -1, share: 1 }] },
      shared: { shells: { prims: [{}, {}] } } },
    shells: { count: 1 }, pn: { count: 2 },
  }) as VtHost;
  expect(tree.counts).toMatchObject({ galaxies: 1, regions: 1, remnants: 2, remnantMaps: 1, nebulae: 2 });
});

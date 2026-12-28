import { afterEach, describe, expect, it, vi } from 'vitest';
import { cameraEye, cameraFocalPx, cameraRotationMatrix, defaultCamera } from '../../../src/engine/render/camera/flight/state';
import { mat3ToQuat } from '../../../src/core/physics/frames/rotation';
import { ensureParamDefaults, makeDefaultObs } from '../../../src/engine/render/camera/defaults';
import { FULL_PX, HOME, Universe, firstDepth, type Host } from '../../../src/session/universe';
import { PRESETS } from '../../../src/makers/cosmos/galaxy/presets/galaxies';
import type { ProceduralGalaxyParams } from '../../../src/makers/cosmos/galaxy/types';
import { entries, fake, KEPT, record } from './fake';
import { FADE_IN_MS } from '../../../src/universe/catalogue/found';
import type { FirstSky } from '../../../src/universe/sky/opening';
import { between, keyOf, sceneSizes, spots, type Seen, type View } from '../../../src/universe/sky/index';
import type { Cone, Place } from '../../../src/universe/interface';
import { Shelf, type Room } from '../../../src/engine/run/memory/shelf';
import { steps, UniverseClock, YEAR_S } from '../../../src/universe/time/clock';
import { TODAY } from '../../../src/universe/time/now';
import { pickRows } from '../../../src/universe/catalogue/index';
import type { Call } from '../../../src/universe/web/pool';

function host(): Host & { made: string[] } {
  const params = ensureParamDefaults(structuredClone(PRESETS.spiral) as ProceduralGalaxyParams), camera = { ...defaultCamera(640, 400), mode: 'fly' as const, flyPos: [0, -12, 5] as [number, number, number], flyQuat: mat3ToQuat([-1, 0, 0, 0, -5 / 13, -12 / 13, 0, -12 / 13, 5 / 13]), fovYDeg: 50 };
  const made: string[] = [];
  return { params, camera, obs: { ...makeDefaultObs(), redshiftZ: 0 }, qualityTier: 'desktop_96k', made, markDirty() {}, markModelDirty() { made.push(String(params.seed)); }, setCameraMode() {},
    renderer: { universe: null, canPrepare: false, sceneState: () => 'shown' } } as never;
}
const until = async (u: Universe, done: () => boolean, most = 400) => { for (let i = 0; i < most && !done(); i++) { u.tick(0.05); await new Promise(r => setTimeout(r, 5)); } expect(done()).toBe(true); };
async function drawn(u: Universe, holds: () => void) {
  for (let left = 1000; ; left--) {
    u.tick(0);
    await new Promise(r => setImmediate(r));
    try { holds(); return; } catch (error) { if (!left) throw error; }
  }
}
class Opening extends Array<Call> {
  universe?: Universe;
  override push(...calls: Call[]) {
    return this.universe?.last.count ? this.length : super.push(...calls);
  }
}
const clocks = ['quick', 'slow'] as const;
const setClock = (clock: typeof clocks[number]) => { let ms = 0; if (clock === 'slow') vi.spyOn(performance, 'now').mockImplementation(() => ms += 1); };
afterEach(() => { vi.restoreAllMocks(); });
const apart = (a: Place, b: Place) => Math.hypot(...between(a, b));

describe('the scene among the galaxies of the catalogue', () => {
  it('keeps the real catalogue positions and finds the same largest visible neighbour as the sky', async () => {
    const h = host(), u = new Universe(h, () => fake(), 1);
    await u.open();
    expect(u.flatCatalogue()).toHaveLength(0);
    await until(u, () => u.last.count > 0);
    const positions = u.flatCatalogue();
    expect(u.flatCatalogue()).toBe(positions);
    const sky = u as unknown as { galaxies(): Seen[]; view(): View; unitKpc(): number };
    const list = sky.galaxies(), view = sky.view();
    const others = list.filter(s => s.key !== u.stage.key && s.fade);
    expect(others.length).toBeGreaterThan(0);
    expect(positions.length).toBe(3 * others.length);
    const home = list.find(s => s.key === u.stage.key)!;
    expect(positions[0]).toBeCloseTo((others[0]!.at[0] - home.at[0]) * 1000 / sky.unitKpc());
    const all = spots(view, list), visible = all.filter(s => s.seen.key !== u.stage.key).sort((a, b) => b.size - a.size);
    const sizes = sceneSizes(view, list, u.stage.key, 0);
    expect(sizes.ownPx).toEqual(all.find(s => s.seen.key === u.stage.key)?.size ?? 0);
    expect(sizes.best).toEqual(visible[0]?.seen.key ?? '');
    expect(sizes.bestPx).toEqual(visible[0]?.size ?? 0);
    u.close();
  });

  it('stays in its galaxy however the head is turned, with a satellite close by', async () => {
    const h = host(), u = new Universe(h, () => fake(), 1);
    await u.open(); await until(u, () => u.last.count > 0);
    const inner = u as unknown as { galaxies(): Seen[]; store: { all: Map<string, Seen>; version: number }; unitKpc(): number; next: unknown; fetching: string };
    h.camera.flyPos = [8 / inner.unitKpc(), 0, 0];
    const home = inner.galaxies().find(s => s.key === u.stage.key)!, near = { ...home, key: '9/1/1/1/1', at: [home.at[0] + 0.03, home.at[1] + 0.03, home.at[2] + 0.02] as [number, number, number] };
    inner.store.all.set(near.key, Object.assign(near, { rank: 0, far: 1, since: -1e6 })); inner.store.version++;
    let seen = 0;
    for (const tilt of [-1.2, 0, 1.2]) for (let i = 0; i < 24; i++) {
      const a = i * Math.PI / 12, c = Math.cos(a), s = Math.sin(a), ct = Math.cos(tilt), st = Math.sin(tilt);
      h.camera.flyQuat = mat3ToQuat([-s, c, 0, -c * st, -s * st, ct, c * ct, s * ct, st]);
      u.tick(0.05);
      seen += +u.targets(9).some(t => t.key === near.key);
      expect(u.stage.key).toBe(keyOf(HOME)); expect(u.empty).toBe(false); expect(inner.next).toBeNull(); expect(inner.fetching).toBe('');
    }
    expect(seen).toBeGreaterThan(0);
    inner.next = { ...u.stage, key: near.key, place: { ...u.stage.place, offset: u.stage.place.offset.map(x => x + 30000) } };
    u.tick(0.05); expect(inner.next).toBeNull(); expect(u.stage.key).toBe(keyOf(HOME));
    u.close();
  });

  it.each([1, 2, 3].map(i => [KEPT[i]!.what, KEPT[i]!] as const))('flies to the %s, makes it the scene, and folds the old one back', async (_, goal) => {
    const h = host(), u = new Universe(h, () => fake(), 1), key = keyOf(goal.at);
    await u.open();
    expect(h.renderer.universe).toBe(u); expect(u.stage.key).toBe(keyOf(HOME));
    await until(u, () => u.last.count > 0);
    const before = structuredClone(h.params), start = u.eye(), there = record(goal.at).place;
    await u.flyTo({ galaxy: goal.at });
    expect(u.travelling).toBe(true);
    let frames = 0, worst = 0, last = u.eye(), was = apart(last, there), stages = [u.stage.key];
    while (u.travelling && frames++ < 3000) {
      u.tick(0.05); await new Promise(r => setTimeout(r, 0));
      const now = u.eye(), left = apart(now, there);
      expect(left).toBeLessThan(was + 1e-9); worst = Math.max(worst, apart(last, now) / Math.min(was, apart(start, last) + 0.05));
      if (stages.at(-1) !== u.stage.key) stages.push(u.stage.key);
      last = now; was = left;
    }
    expect(u.travelling).toBe(false); expect(worst).toBeLessThan(0.45);
    await until(u, () => u.stage.key === key && !u.empty);
    expect(stages[0]).toBe(keyOf(HOME)); expect(stages.at(-1)).toBe(key); expect(new Set(stages).size).toBe(stages.length);
    expect(h.params.ages).toBeDefined(); expect(h.obs.universeAt).toBe(key); expect(u.trouble).toBe('');
    const at = u.targets(1)[0]!;
    expect(at.key).toBe(key); expect(Math.abs(at.x - 320)).toBeLessThan(1); expect(Math.abs(at.y - 200)).toBeLessThan(1); expect(at.size).toBeGreaterThan(FULL_PX * 0.4);
    await u.flyTo({ galaxy: HOME });
    for (let i = 0; i < 3000 && u.travelling; i++) { u.tick(0.05); await new Promise(r => setTimeout(r, 0)); }
    await until(u, () => u.stage.key === keyOf(HOME) && !u.empty);
    expect(h.params).toEqual(before); expect(h.obs.universeAt).toBeUndefined();
    u.close(); expect(h.renderer.universe).toBeNull();
  });
  it('picks a galaxy of the sky by its picture, never the one drawn in full', async () => {
    const h = host(), u = new Universe(h, () => fake(), 1);
    await u.open(); await until(u, () => u.last.count > 0);
    h.camera.flyPos = [0, -1200 * 12 / 13, 1200 * 5 / 13]; h.camera.fovYDeg = 100;
    const all = u.targets(9), t = all.find(q => q.key !== keyOf(HOME))!;
    h.camera.flyPos = [0, -120 * 12 / 13, 120 * 5 / 13]; const own = u.targets(9).find(q => q.key === keyOf(HOME))!;
    expect(u.pick(own.x, own.y)?.key).not.toBe(own.key);
    h.camera.flyPos = [0, -1200 * 12 / 13, 1200 * 5 / 13];
    expect(u.pick(t.x, t.y)!.key).toBe(t.key); expect(u.pick(t.x, t.y)!.where).toEqual({ galaxy: KEPT.find(k => keyOf(k.at) === t.key)!.at });
    u.close();
  });
  it('draws nothing of a scene from far away, and shows it again near by', async () => {
    const h = host(), u = new Universe(h, () => fake(), 1);
    await u.open(); await until(u, () => u.last.count > 0);
    const near = h.camera.flyPos!; expect(u.empty).toBe(false);
    h.camera.flyPos = [0, -1500, 0]; h.camera.flyQuat = mat3ToQuat([-1, 0, 0, 0, 0, -1, 0, -1, 0]); u.tick(0.05);
    expect(u.empty).toBe(true); expect(u.targets(9).some(t => t.key === keyOf(HOME))).toBe(true);
    h.camera.flyPos = near; u.tick(0.05); expect(u.empty).toBe(false);
    u.close();
  });
  it('sends the points of a turning camera nothing new, and of another lens only their weights', async () => {
    const h = host(), u = new Universe(h, () => fake(), 1); await u.open(); await until(u, () => u.last.magnitude >= u.goal && u.shownTo === u.goal, 3000);
    await new Promise(r => setTimeout(r, FADE_IN_MS + 100)); u.tick(0.05);
    const look = (turn: number, focal: number, x = 0) => u.sky({ width: 640, height: 400, focal, rotation: [Math.cos(turn), 0, Math.sin(turn), 0, 1, 0, -Math.sin(turn), 0, Math.cos(turn)], position: [x, 0, 0], unitKpc: 4.7 }, [.65, .55, .45], 5000, { reach2: 1e8 }).points!;
    const a = look(0, 600), b = look(.3, 600), c = look(.3, 900), d = look(.3, 900, 40);
    expect(a.records.length / 16).toBe(a.weights.length); expect(a.weights.length).toBeGreaterThan(0);
    expect(b.records).toBe(a.records); expect(b.weights).toBe(a.weights); expect(c.records).toBe(a.records); expect(c.weightKey).not.toBe(a.weightKey); expect(d.records).toBe(a.records); expect(d.weightKey).not.toBe(c.weightKey);
  });
  it('uses the shown camera for the catalogue and holds the player voyage and galaxy during map flight', async () => {
    const h = host(), u = new Universe(h, () => fake(), 1);
    await u.open(); await until(u, () => u.last.count > 0);
    const stage = u.stage.key, goal = KEPT[1]!;
    const shown = structuredClone(h.camera);
    const first = u.targets(1)[0]!;
    Object.assign(h, { shownCamera: shown, holdScene: true });
    await u.flyTo({ galaxy: goal.at });
    const mapAt: [number, number, number] = [0, -1500, 0];
    h.camera.flyPos = mapAt;
    u.tick(.05);
    expect(h.camera.flyPos).toEqual(mapAt);
    expect(u.travelling).toBe(true);
    expect(u.empty).toBe(false);
    expect(u.stage.key).toBe(stage);
    expect(u.targets(1)[0]).toEqual(first);
    Object.assign(h, { holdScene: false });
    u.halt();
    await u.flyTo({ galaxy: goal.at }, 1);
    expect(u.travelling).toBe(false);
    expect(h.camera.flyPos).not.toEqual(mapAt);
    u.close();
  });
  it('takes no galaxy away on a turn, a drag, a longer lens or a coarser picture', async () => {
    const h = host(), asked: Call[] = []; let give = entries; const none = () => pickRows(entries(), []);
    const u = new Universe(h, () => fake(asked, () => give()), 1), c = h.camera, on = () => u.targets(99).map(t => t.key).sort(), cones = () => asked.filter(q => q.method === 'stream').map(q => q.args[0] as Cone);
    c.flyPos = [0, -1200 * 12 / 13, 1200 * 5 / 13]; c.fovYDeg = 100;
    await u.open(); await until(u, () => u.last.magnitude >= u.goal && u.shownTo === u.goal, 3000); await new Promise(r => setTimeout(r, 700)); u.tick(0.05);
    const before = on(), straight = [...c.flyQuat!] as typeof c.flyQuat; expect(before.length).toBeGreaterThan(2);
    give = none; const drawn = () => Array.from(u.sky({ width: c.width, height: c.height, focal: cameraFocalPx(c), rotation: cameraRotationMatrix(c), position: cameraEye(c), unitKpc: 4.7 }, [.65], 5000, { reach2: 1e8 }).points!.weights).filter(w => w > 0).length, points = drawn();
    for (let i = 0; i <= 40; i++) { const a = Math.sin(i / 40 * Math.PI) * .9; c.flyQuat = mat3ToQuat([-Math.cos(a), -Math.sin(a), 0, 5 / 13 * Math.sin(a), -5 / 13 * Math.cos(a), -12 / 13, 12 / 13 * Math.sin(a), -12 / 13 * Math.cos(a), 5 / 13]); u.tick(0.05); await new Promise(r => setTimeout(r, 1)); expect(drawn()).toBeGreaterThanOrEqual(points); }
    c.flyQuat = straight; u.tick(0.05); expect(on()).toEqual(before);
    const n = cones().length, goal = u.goal; c.width /= 4; c.height /= 4; u.tick(0.05); expect(u.goal).toBeCloseTo(goal, 9); expect(on()).toEqual(before); c.width *= 4; c.height *= 4; u.tick(0.05); expect(cones()).toHaveLength(n);
    c.fovYDeg = 30; await until(u, () => cones().length > n, 50); expect(cones().at(-1)!.cut.magnitude).toBeGreaterThanOrEqual(goal);
    c.fovYDeg = 100; u.tick(0.05); await until(u, () => u.shownTo === u.goal); expect(on()).toEqual(before); expect(u.trouble).toBe('');
    u.close();
  }, 20000);
  it('takes in the shipped sky, and asks only for what goes deeper', async () => {
    const h = host(), asked: Call[] = [], quiet = () => { const p = fake(asked), post = p.postMessage.bind(p); return Object.assign(p, { postMessage(m: unknown) { if ((m as Call).method === 'stream') asked.push(m as Call); else post(m); } }); };
    const u = new Universe(h, quiet, 1), from = record(HOME).place; h.camera.fovYDeg = 100;
    await u.open(undefined, undefined, async () => ({ from, looks: [{ axis: [0, 0, 1], half: Math.PI, magnitude: 14 }], entries: entries() })); await new Promise(r => setTimeout(r, 5));
    u.tick(0.05); const cone = asked.filter(q => q.method === 'stream').at(-1)!.args[0] as Cone; expect(cone.cut.magnitude).toBeGreaterThan(14);
    await until(u, () => u.shownTo === u.goal); await new Promise(r => setTimeout(r, 700)); u.tick(0.05); expect(u.targets(9).length).toBeGreaterThan(2); expect(u.trouble).toBe('');
    u.close();
  });
  it('asks for the shipped sky at once, shows its picture without it, and drops the question that the file has answered', async () => {
    const h = host(), asked: Call[] = [], quiet = () => { const p = fake(asked), post = p.postMessage.bind(p); return Object.assign(p, { postMessage(m: unknown) { if ((m as Call).method === 'stream') asked.push(m as Call); else post(m); } }); };
    const u = new Universe(h, quiet, 1), from = record(HOME).place; h.camera.fovYDeg = 100; let wanted = false, come: (f: FirstSky) => void = () => {};
    const opened = u.open(undefined, undefined, () => { wanted = true; return new Promise(yes => { come = yes; }); }); expect(wanted).toBe(true);
    await opened; expect(h.renderer.universe).toBe(u); u.tick(0.05); const first = asked.find(q => q.method === 'stream')!; expect(asked.some(q => q.method === 'stop')).toBe(false);
    come({ from, looks: [{ axis: [0, 0, 1], half: Math.PI, magnitude: 14 }], entries: entries() });
    await vi.waitFor(() => expect(asked.filter(q => q.method === 'stop').map(q => q.args[0])).toEqual([first.id]), 10000); expect(u.trouble).toBe('');
    u.close();
  });
  it('stops a question when the camera has left what it asked for', async () => {
    const asked: Call[] = [], h = host(), quiet = () => { const p = fake(asked), post = p.postMessage.bind(p); return Object.assign(p, { postMessage(m: unknown) { if ((m as Call).method === 'stream') asked.push(m as Call); else post(m); } }); };
    const u = new Universe(h, quiet, 1), of = (m: string) => asked.filter(q => q.method === m); await u.open(); u.tick(0.05); expect(of('stream')).toHaveLength(1);
    u.tick(0.05); expect(of('stream')).toHaveLength(1); expect(of('stop')).toHaveLength(0);
    h.camera.flyQuat = mat3ToQuat([1, 0, 0, 0, 0, -1, 0, 1, 0]); u.tick(0.05);
    expect(of('stop').map(q => q.args[0])).toEqual([of('stream')[0]!.id]); expect(of('stream')).toHaveLength(2);
    u.close(); expect(of('stop')).toHaveLength(2);
  });
  it('asks less of a wide field than of a narrow one', () => {
    expect(firstDepth(0.9)).toBe(11); expect(firstDepth(0.01)).toBeGreaterThan(firstDepth(0.1)); expect(firstDepth(1e-5)).toBe(20);
  });
  it('opens a link at the galaxy it names, in its own axes', async () => {
    const h = host(), u = new Universe(h, () => fake(), 1);
    await u.open(keyOf(HOME));
    expect(u.stage.own).toBe(false); expect(u.stage.axes[2]).not.toEqual([0, 0, 1]);
    const asked: Call[] = [], invalid = new Universe(host(), () => fake(asked), 1);
    await invalid.open('9/1/2');
    expect(invalid.trouble).toBe('Choose a galaxy in the catalogue');
    expect(asked.some(call => call.method === 'record')).toBe(false);
    invalid.close();
    u.close();
  }, 60000);
  it('finds its tiles again at the next visit, on the one shelf and under the name of the build', async () => {
    const all = new Map<string, object>(), room: Room = { get: async n => all.get(n), put: async (n, made) => { all.set(n.name, made); }, touch: async () => {}, drop: async () => {}, notes: async () => [] };
    const visit = async (build: string) => {
      const asked: Call[] = [], shelf = new Shelf(room), u = new Universe(host(), () => { const p = fake(asked), post = p.postMessage.bind(p); return Object.assign(p, { postMessage(m: unknown) { const c = m as Call; if (c.method !== 'save') return post(m); asked.push(c); queueMicrotask(() => p.onmessage?.({ data: { id: c.id, value: Uint8Array.of(1, 2, 3).buffer } })); } }); }, 1);
      await u.remember(build, shelf); await (u as unknown as { keepTiles(): Promise<void> }).keepTiles(); await shelf.settled(); u.close();
      return asked.filter(c => c.method === 'load').map(c => [...new Uint8Array(c.args[0] as ArrayBuffer)]);
    };
    expect(await visit('one')).toEqual([]); expect(await visit('one')).toEqual([[1, 2, 3]]); expect(await visit('two')).toEqual([]);
    expect([...all.keys()].map(k => k.split('|')[0])).toEqual(['one', 'two']);
  });
});

it('shows the stars of an already available catalogue on the handover tick', async () => {
  const h = host(), u = new Universe(h, () => fake(), 1);
  await u.open();
  await until(u, () => u.last.count > 0);
  const before = u.stage;
  await u.flyTo({ galaxy: KEPT[1]!.at });
  await until(u, () => u.stage !== before);
  expect(u.empty).toBe(false);
  const shown = [...u.flatRows().changes()].flatMap(edit => edit?.keys ?? []);
  expect(shown.length).toBeGreaterThan(0);
  expect(shown).not.toContain(u.stage.key);
  u.close();
});

it.each(clocks)('keeps the exact first record, companion search, streamed cone and sky mean by build and seed, by a %s clock', async clock => {
  setClock(clock);
  const cache = new Map<string, object>();
  const room: Room = {
    async get(k) { return structuredClone(cache.get(k)); },
    async put(n, made) { cache.set(n.name, made); },
    async touch() {}, async drop() {}, async notes() { return []; },
  };
  const visit = async (build: string, seed = 1, turn = false) => {
    const asked = new Opening(), h = host(), shelf = new Shelf(room);
    const u = asked.universe = new Universe(h, () => fake(asked), 1, seed);
    await u.remember(build, shelf);
    await u.open(keyOf(HOME));
    if (turn) h.camera.fovYDeg = 10;
    await drawn(u, () => { expect(u.last.count).toBe(KEPT.length); });
    await shelf.settled();
    expect(u.trouble).toBe('');
    u.close();
    return [...new Set(Array.from(asked, m => m.method))].filter(m => m !== 'open').sort();
  };
  const cold = ['look', 'mean', 'record', 'stream'];
  expect(await visit('one')).toEqual(cold);
  expect(await visit('one')).toEqual([]);
  expect(await visit('one', 1, true)).toContain('stream');
  expect(await visit('two')).toEqual(cold);
  expect(await visit('two', 7)).toEqual(cold);
});

it('reuses the preview pick and record without replacing a guest on an implicit start', async () => {
  const cache = new Map<string, object>();
  const shelf = new Shelf({ get: async name => structuredClone(cache.get(name)), put: async (note, value) => { cache.set(note.name, value); },
    async touch() {}, async drop() {}, async notes() { return []; } });
  const chosen = KEPT[1]!.at;
  for (const preview of [true, false]) {
    const asked: Call[] = [], h = host(), before = structuredClone(h.params);
    const worker = fake(asked), post = worker.postMessage.bind(worker);
    worker.postMessage = message => {
      const call = message as Call;
      if (call.method !== 'pick') return post(message);
      asked.push(call);
      worker.onmessage?.({ data: { id: call.id, value: { ok: true, value: chosen } } });
    };
    const u = new Universe(h, () => worker, 1, 7);
    await u.remember('same', shelf);
    if (preview) await u.prepareStart('spiral');
    await u.open(undefined, preview ? 'spiral' : undefined);
    await shelf.settled();
    expect(u.stage.key).toBe(keyOf(chosen));
    expect(u.stage.own).toBe(!preview);
    if (preview) expect(h.obs.universeAt).toBe(keyOf(chosen));
    else expect(h.params).toEqual(before);
    expect(asked.map(c => c.method).filter(m => m === 'pick' || m === 'record')).toEqual(preview ? ['pick', 'record'] : []);
    u.close();
  }
});

it.each(clocks)('never replays an interrupted cone as a complete search, by a %s clock', async clock => {
  setClock(clock);
  const cache = new Map<string, object>();
  const shelf = new Shelf({ get: async name => cache.get(name), put: async (note, value) => { cache.set(note.name, value); },
    async touch() {}, async drop() {}, async notes() { return []; } });
  const calls: Call[] = [], partial = fake(calls), post = partial.postMessage.bind(partial);
  partial.postMessage = message => {
    const { id, method } = message as Call;
    if (method !== 'stream') return post(message);
    partial.onmessage?.({ data: { id, more: true, value: pickRows(entries(), [0]) } });
    first.watch = { survey() {} };
    partial.onmessage?.({ data: { id } });
  };
  const first = new Universe(host(), () => partial, 1);
  await first.remember('same', shelf);
  await first.open(keyOf(HOME));
  await drawn(first, () => { expect(calls.some(c => c.method === 'stop')).toBe(true); });
  await shelf.settled();
  expect(first.last.count).toBe(0);
  first.close();
  const asked = new Opening(), second = asked.universe = new Universe(host(), () => fake(asked), 1);
  await second.remember('same', shelf);
  await second.open(keyOf(HOME));
  await drawn(second, () => { expect(second.last.count).toBe(KEPT.length); });
  expect(Array.from(asked).filter(q => q.method === 'stream')).toHaveLength(1);
  second.close();
});

it.each(clocks)('keys shelf records, companions and first cones by epoch and publishes through each epoch store, by a %s clock', async clock => {
  setClock(clock);
  const cache = new Map<string, object>();
  const room: Room = {
    async get(k) { return structuredClone(cache.get(k)); },
    async put(n, made) { cache.set(n.name, made); },
    async touch() {}, async drop() {}, async notes() { return []; },
  };
  const past = steps(-1e9 * YEAR_S);
  const visit = async (at: bigint, seekTo?: bigint) => {
    const asked = new Opening(), clock = new UniverseClock(), h = Object.assign(host(), { clock }), shelf = new Shelf(room);
    clock.now = at;
    const u = asked.universe = new Universe(h, () => fake(asked), 1, 1);
    u.detect(1e9);
    await u.remember('one', shelf);
    await u.open(keyOf(HOME));
    await drawn(u, () => { expect(u.last.count).toBe(KEPT.length); });
    await shelf.settled();
    expect(u.catalogue().list).toHaveLength(KEPT.length);
    if (seekTo !== undefined) {
      asked.length = 0;
      clock.now = seekTo;
      await drawn(u, () => {
        expect(u.now).toBe(TODAY);
        expect(u.catalogue().list).toHaveLength(KEPT.length);
      });
    }
    u.close();
    return Array.from(asked, m => m.method).filter(m => m !== 'open').sort();
  };
  expect(await visit(0n)).toEqual(['look', 'mean', 'record', 'stream']);
  expect(await visit(past)).toEqual(['look', 'record', 'stream']);
  expect(await visit(past)).toEqual([]);
  expect(await visit(past, 0n)).toEqual([]);
});

it('keeps a successful record after a worker refusal and never caches the refusal', async () => {
  const asked: Call[] = [], worker = fake(asked), send = worker.postMessage.bind(worker);
  const stored = new Map<string, object>();
  const shelf = new Shelf({
    get: async key => stored.get(key), put: async (note, value) => { stored.set(note.name, value); },
    async touch() {}, async drop() {}, async notes() { return []; },
  });
  let refused = false;
  worker.postMessage = message => {
    const call = message as Call;
    if (call.method !== 'record' || refused) return send(message);
    refused = true;
    worker.onmessage?.({ data: { id: call.id, error: 'lost worker' } });
  };
  const u = new Universe(host(), () => worker, 1);
  try {
    await u.remember('one', shelf);
    await u.open();
    expect(u.trouble).toBe('The catalogue worker could not return this galaxy');
    await shelf.settled();
    expect(stored.size).toBe(0);
    const next = await u.record({ galaxy: HOME });
    expect(next).toEqual({ ok: true, value: record(HOME) });
    await shelf.settled();
    expect(await u.record({ galaxy: HOME })).toEqual(next);
    expect(asked.filter(call => call.method === 'record')).toHaveLength(1);
  } finally { u.close(); }
});

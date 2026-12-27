import { LivingStore } from '../../../src/kinds/planet/living/living';
import { Universe, type Host } from '../../../src/session/universe';
import type { Call } from '../../../src/universe/pool';
import { fake, KEPT } from '../universe-fake';
import { finestLevel } from '../../../src/core/cube';
import { hold, keyOf } from '../../../src/kinds/planet/living/relief';
import { work, stopWork, supplyWorkers } from '../../../src/engine/work';
import { warmBody, forgetWarm } from '../../../src/ui/warm';
import { groundPort } from '../../../src/ui/planet-port';
import type { Engine } from '../../../src/ui/engine';
import { lightTable, starLight, surfacesOf, type SurfaceAsk } from '../../../src/kinds/star/star-light';
import { sunLaws } from '../../../src/makers/field/sun-rows';
import { sunStar } from '../../../src/kinds/star/sun';
import { atOnce } from '../../../src/makers/galaxy/slices';
import { DAY, SUN_M } from '../../../src/universe/systems/record';
import { solar } from '../../../src/universe/solar';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { READY, handCount, workerCrew, answerJobs, type CrewCall } from '../../../src/engine/crew';
import { arraysOf, Jobs, madeBytes, type Crew } from '../../../src/engine/jobs';
import { Memory, memoryBytes } from '../../../src/engine/memory';
import { planetJobs } from '../../../src/kinds/planet/living/work';
import { giantJobs } from '../../../src/kinds/planet/giants/jobs';
import { planetPlan, groundPage, askLife, climateOf } from '../../../src/kinds/planet/requests';
import { systemJobs, systemOf } from '../../../src/engine/body/system-work';
import { slices } from '../../../src/engine/slices';
import { NONE } from '../../../src/universe/common';
import type { Spec } from '../../../src/universe/systems/record';
import { prepare } from '../../../src/session/warm';
import { world } from '../../../src/kinds/planet/land/relief';
import { makePage } from '../../../src/kinds/planet/land/page';
import { WORLDS } from '../../../src/kinds/planet/living/record';
import { globe } from '../../../src/kinds/planet/living/globe';
import { layMap } from '../../../src/kinds/planet/giants/work';
import { STEEP } from '../../../src/kinds/planet/giants/look';
import { against, places, type Listed } from '../../../tools/rules.mjs';

const source = { id: 'test', jobs: { work: { estimateMs: 1, remember: true, run: (n: number) => ({ n }) } } };
const memory = () => new Memory(memoryBytes(false), 60000, () => 0);
const later = async () => { await Promise.resolve(); await Promise.resolve(); };

it('leaves cores free, including two on mobile, and uses the remaining cores', () => {
  expect([1, 4, 8, 11].map(n => handCount(n, false))).toEqual([1, 3, 6, 7]);
  expect([2, 4, 8].map(n => handCount(n, true))).toEqual([1, 2, 6]);
});

it('promotes a shared job, drops unwanted work and leaves other askers alone', async () => {
  const calls: number[] = [], next: (() => void)[] = [];
  const jobs = new Jobs({ size: 1, stop() {}, run: (_, __, data) => new Promise(resolve => {
    calls.push(data as number); next.push(() => resolve({ data }));
  }) });
  const a = new AbortController(), b = new AbortController();
  const start = jobs.request(source, 'work', 0, 'screen');
  const gone = jobs.request(source, 'work', 1, 'standing', a.signal);
  const low = jobs.request(source, 'work', 2, 'preview', b.signal);
  const second = jobs.request(source, 'work', 3, 'going');
  const first = jobs.request(source, 'work', 2, 'standing');
  const same = jobs.request(source, 'work', 2, 'marked');
  a.abort(); b.abort();
  await expect(gone).rejects.toHaveProperty('name', 'AbortError');
  await expect(low).rejects.toHaveProperty('name', 'AbortError');
  for (const result of [start, first, second]) { next.shift()!(); await result; }
  expect(await first).toBe(await same);
  expect(calls).toEqual([0, 2, 3]);
});

it('joins a frame to a preview and takes a warm result through the ordinary frame path', async () => {
  const run = vi.fn(async () => ({ table: new Uint8Array(4) }));
  const jobs = new Jobs({ size: 1, run, stop() {} }, undefined, undefined, memory());
  const ask = () => { jobs.ask(source, 'work', 2, 40); jobs.begin(source); };
  const p = jobs.request(source, 'work', 2, 'preview');
  ask();
  expect(await p).toBe(jobs.take(source, 100)[0]!.made);
  ask(); await later();
  expect(jobs.take(source, 100)[0]!.made).toBe(await p);
  expect(run).toHaveBeenCalledTimes(1);
});

it('replaces a hung hand, ignores its late reply and gives its work to another', async () => {
  vi.useFakeTimers();
  try {
    const made: { sent: CrewCall[]; terminate: ReturnType<typeof vi.fn>; onmessage?: (e: unknown) => void }[] = [];
    const crew = workerCrew(() => {
      const sent: CrewCall[] = [], w = { sent, postMessage: (m: CrewCall) => sent.push(m), terminate: vi.fn() };
      made.push(w); return w as unknown as Worker;
    }, 2);
    const jobs = new Jobs(crew);
    const stuck = jobs.request(planetPlan, 'sea', { seed: 1 }, 'going');
    const after = jobs.request(planetPlan, 'sea', { seed: 2 }, 'going');
    const free = jobs.request(source, 'work', 3, 'screen');
    expect(made.map(w => w.sent.length)).toEqual([1, 1]);
    const reply = (hand: number, m: number) => {
      const w = made[hand]!;
      w.onmessage!({ data: { id: w.sent.at(-1)!.id, made: { m } } });
    };
    for (const w of made) w.onmessage!({ data: READY });
    reply(1, 3); await free;
    vi.advanceTimersByTime(20000);
    expect(made[0]!.terminate).toHaveBeenCalledOnce();
    reply(0, 4);
    const seedOf = ({ data }: CrewCall) => (data as { seed: number }).seed;
    for (const seed of [1, 2]) {
      const hand = made.findIndex((w, i) => i > 0 && w.sent.length > 0 && seedOf(w.sent.at(-1)!) === seed);
      reply(hand, 10 * seed);
      expect(await (seed === 1 ? stuck : after)).toEqual({ m: 10 * seed });
    }
    jobs.stop();
  } finally { vi.useRealTimers(); }
});

it('counts aliased buffers once, drops by use and age, and transfers every nested result', () => {
  const a = new Float32Array(8), made = { a, sheets: [{ b: a.subarray(1) }, new Uint8Array(4)] };
  expect(madeBytes(made)).toBe(36);
  const copy = structuredClone(made, { transfer: arraysOf(made) });
  expect(a.byteLength).toBe(0);
  let now = 0;
  const m = new Memory(76, 10, () => now);
  m.put('a', copy); m.put('b', copy);
  expect(m.get('a')).toBe(copy);
  m.put('c', copy);
  expect(m.get('b')).toBeUndefined(); expect(m.bytes).toBe(76);
  now = 11; m.trim();
  expect(m.bytes).toBe(0);
  expect(memoryBytes(true)).toBeLessThan(memoryBytes(false));
});

const land = { seed: 4, gravity: 3.71, oldestGyr: 3.85 }, radiusM = 3.3895e6;
const sphere = { land, radiusM, position: [0, 0, 0] as [number, number, number], id: 'world', temperatureK: 0 };
const faces = Array.from({ length: 6 }, (_, face) => ({ land, radiusM, face, level: 0, i: 0, j: 0 }));
const digest = (made: object) => {
  const hash = createHash('sha256');
  arraysOf(made).forEach(buffer => hash.update(new Uint8Array(buffer)));
  return hash.digest('hex');
};

it('warms the actual six pages once and preserves the old bytes with one, two or eight hands', async () => {
  const dry = world(land, radiusM);
  const expected = faces.map(j => digest(makePage(dry, j.face, 0, 0, 0)));
  for (const size of [1, 2, 8]) {
    const run = answerJobs([planetJobs, giantJobs]);
    let calls = 0;
    const crew: Crew = { size, stop() {}, async run(source, job, data) {
      const { reply, move } = await run({ id: ++calls, source, job, data: structuredClone(data) });
      if ('error' in reply) throw Error(reply.error);
      return structuredClone(reply.made, { transfer: move });
    } };
    const jobs = new Jobs(crew, undefined, undefined, memory());
    await prepare(jobs, { sphere }, 'going', new AbortController().signal);
    const got = await Promise.all([...faces].reverse().map(j => groundPage(jobs, j, 'standing')));
    expect(got.reverse().map(x => digest(x.page))).toEqual(expected);
    expect(calls).toBe(6);
  }
});

it('keeps the original globe and Saturn weather bytes', async () => {
  const file = Uint8Array.from(readFileSync(new URL('../../../src/kinds/planet/giants/maps/saturn.map', import.meta.url))).buffer;
  const saturn = await layMap({ file, radiusKm: 60268, steep: STEEP });
  const values = [digest(globe(WORLDS.wet, 6.2e6)), digest(saturn)];
  // source: Saturn's levels before optimisation; the globe under the solved climate (9470169b3), which changed every map but `inland`; in array order
  expect(values).toEqual([
    '517604298141fbc8dc1a596fcd7bbc4c6abf6f20515641d073c4bdb0be1e9f8e',
    'c971e978d087fef84ffb5d41a3908da18dcb353bd82a04322ece84b5b1680407',
  ]);
});

it('keeps the planet makers off the page and the large hosts under their ceilings', () => {
  const list = JSON.parse(readFileSync('tools/rules.json', 'utf8')) as Listed[];
  const files = ['engine/renderer', 'ui/engine', 'ui/search-page', 'kinds/planet/land/store', 'kinds/planet/living/living',
    'kinds/planet/giants/work', 'ui/maps-near', 'ui/places-near', 'engine/jobs', 'engine/crew', 'session/warm', 'engine/slices',
    'engine/body/cloud', 'engine/body/cloud-work', 'engine/body/arrive-work', 'engine/body/system', 'engine/body/system-work',
    'kinds/planet/living/globe', 'kinds/planet/living/work', 'kinds/planet/requests', 'kinds/planet/giants/look',
    'kinds/planet/land/work', 'kinds/planet/maps/ground', 'kinds/star/atmosphere', 'kinds/star/star-light', 'session/universe',
    'ui/rows', 'ui/warm', 'ui/chart', 'engine/work', 'engine/buffers', 'engine/memory', 'engine/shelf'];
  const texts = new Map(files.map(name => [`src/${name}.ts`, readFileSync(`src/${name}.ts`, 'utf8')]));
  expect(against(list, places(texts)).fresh).toEqual([]);
  for (const [file, text] of texts) {
    const allowed = file.endsWith('/renderer.ts') ? ['../kinds/worker.ts', '../makers/galaxy/catalogue-worker.ts', '../makers/galaxy/catalogue-worker.ts']
      : file.endsWith('/search-page.ts') ? ['../search/worker.ts'] : file.endsWith('/universe.ts') ? ['../universe/worker.ts'] : [];
    const scripts = Array.from(text.matchAll(/new Worker\(new URL\('([^']+)'/g), m => m[1]!);
    for (const script of scripts) {
      expect(allowed, 'Send planet makers to Jobs in ' + file).toContain(script);
      allowed.splice(allowed.indexOf(script), 1);
    }
    if (file.endsWith('/living.ts')) expect(text, file).not.toContain('weatherMap(');
  }
});

it('pauses for a landing, resumes in the same hand, and frees abandoned slices', async () => {
  const events: string[] = [];
  const source = { id: 'sliced', jobs: { work: {
    estimateMs: 1,
    run: (n: number) => { events.push('screen'); return { n }; },
    steps: function* (n: number) {
      if (!n) { events.push('screen'); return { n }; }
      try { events.push('first'); yield; events.push('last'); return { n }; }
      finally { events.push('release'); }
    },
  } } };
  const run = slices([source]);
  const crew = workerCrew(() => {
    const w = {
      onmessage: (_message: unknown) => {}, terminate() {},
      postMessage: async (call: CrewCall) => {
        const result = await run(call);
        if (result) w.onmessage({ data: result.reply });
      },
    };
    return w as unknown as Worker;
  }, 1);
  const jobs = new Jobs(crew);
  const a = jobs.request(source, 'work', 1, 'preview');
  const b = jobs.request(source, 'work', 0, 'standing');
  await Promise.all([a, b]);
  expect(events).toEqual(['first', 'screen', 'last', 'release']);
  const controller = new AbortController();
  const c = jobs.request(source, 'work', 2, 'preview', controller.signal);
  controller.abort();
  await expect(c).rejects.toHaveProperty('name', 'AbortError');
  expect(events.slice(4)).toEqual(['first', 'release']);
  jobs.stop();
});

it('uses the same record for a prepared system and its selected body', async () => {
  const jobs = new Jobs({ size: 1, stop() {}, async run(_, name, input) {
    if (name !== 'record') throw Error(name);
    return systemJobs.jobs.record.run(input as Spec);
  } }, undefined, undefined, memory());
  const system = { seed: 13, mass: 1, age: 4, metals: 0, at: [0, 0, 0] as [number, number, number] };
  const signal = new AbortController().signal;
  await prepare(jobs, { system, how: NONE }, 'preview', signal);
  await prepare(jobs, { system, body: 'A', how: NONE }, 'going', signal);
  expect(jobs.peek(systemJobs, 'record', system)).toEqual(systemJobs.jobs.record.run(system));
  expect(jobs.count.made).toBe(1);
});

it('keeps the original atmosphere bytes and only locates each band sample once', () => {
  const all = [2100, 4100, 5777, 34000].map(teff => starLight.jobs.surface.run({ teff, logg: 4.44, feh: -.2 }));
  let reads = 0;
  const bands = { channels: [[[.01, .1], [.44, .9]], [[.55, 1]], [[.8, .3], [100, .7]]] as [number, number][][], get z() { reads++; return .2; } };
  const table = lightTable(all, bands);
  // source: star-light.ts with the original pressure iteration, four temperatures and five band samples
  expect(digest({ all, table })).toBe('574c294bea451842da479473a64213323443c46e86b5e3e17683af75b44996b0');
  expect(reads).toBeLessThanOrEqual(5);
}, 60000);

it('makes the six roots before following a landing down to its finest tile', async () => {
  const levels: number[] = [];
  const jobs = new Jobs({ size: 2, stop() {}, async run(_, name, data) {
    expect(name).toBe('page');
    levels.push((data as { level: number }).level);
    return {};
  } });
  await prepare(jobs, { sphere, direction: [1, 0, 0] }, 'going', new AbortController().signal);
  expect(levels).toEqual([...Array(6).fill(0), ...Array.from({ length: finestLevel(radiusM) }, (_, i) => i + 1)]);
});

it('reuses weather after a globe crosses a worker boundary and keys each column by its own position', async () => {
  const planet = { ...WORLDS.wet, seed: 722 }, globe = {} as never, weather = new Uint8Array(4);
  const run = vi.fn(async (_: string, job: string) => job === 'globe' ? { globe, weather } : { pages: [job] });
  const jobs = new Jobs({ size: 1, stop() {}, run }, undefined, undefined, memory());
  await climateOf(jobs, planet, radiusM, 'going');
  hold(keyOf(planet, radiusM), structuredClone(globe));
  expect((await climateOf(jobs, planet, radiusM, 'screen')).weather).toBe(weather);
  for (const x of [1, 0]) await askLife(jobs, { planet, radiusM, pages: {
    cells: [{ page: 0, step: 0 }], at: [[0, 0, 1], [x, 1 - x, 0]], side: 256, finest: 1,
  } }, 'screen');
  expect(run.mock.calls.map(c => c[1])).toEqual(['globe', 'pages']);
});

it('prepares the galaxy once for its address and clock and cancels obsolete previews', async () => {
  const calls: Call[] = [], prefetchScenario = vi.fn(), galaxy = KEPT[1]!.at;
  const host = { markDirty() {}, renderer: { canPrepare: true, prefetchScenario }, qualityTier: 'desktop_96k' } as unknown as Host;
  const universe = new Universe(host, () => fake(calls), 1);
  const jobs = new Jobs({ size: 1, stop() {}, run: async () => { throw Error('unexpected'); } });
  const c = new AbortController();
  const preview = prepare(jobs, { galaxy, universe }, 'preview', c.signal);
  const arrival = universe.record({ galaxy });
  await Promise.all([preview, arrival]);
  expect(prefetchScenario).toHaveBeenCalledOnce();
  expect(calls.filter(c => c.method === 'record')).toHaveLength(1);
  await universe.record({ galaxy }, universe.now.eta - 1);
  expect(calls.filter(c => c.method === 'record')).toHaveLength(2);
  const stale = universe.prepareVisit(galaxy, c.signal);
  c.abort(); await stale;
  expect(prefetchScenario).toHaveBeenCalledOnce();
  universe.close();
});

it('joins a map sheet to its live preview even when the map mark is removed', async () => {
  const calls: CrewCall[] = [];
  vi.stubGlobal('Worker', class {});
  let reply!: (made: object) => void;
  supplyWorkers(() => {
    const hand = { postMessage(m: CrewCall) {
      calls.push(m);
      reply = made => hand.onmessage({ data: { id: m.id, made } });
    }, onmessage(_: unknown) {}, terminate() {} };
    return hand as unknown as Worker;
  });
  try {
    const e = { sphere: () => sphere } as unknown as Engine;
    warmBody(e, sphere.id, 'marked');
    const port = groundPort(() => { throw Error('Lost the map'); })!;
    const seen = vi.fn();
    port.onmessage = seen;
    port.postMessage({ id: 3, ground: { land, radiusM, map: null } });
    forgetWarm(e);
    expect(calls.map(c => c.job)).toEqual(['ground']);
    reply({ ground: { heights: new Float32Array(2) } });
    await later(); await later();
    expect(seen).toHaveBeenCalledOnce();
    expect(work().count.made).toBe(1);
  } finally { stopWork(); vi.unstubAllGlobals(); }
});

it('drops the old visible globe at the next slice when the viewer leaves', async () => {
  const calls: unknown[] = [];
  let pause!: () => void;
  supplyWorkers(() => {
    const hand = { onmessage(_: unknown) {}, terminate() {}, postMessage(m: CrewCall) {
      calls.push(m);
      pause = () => hand.onmessage({ data: { id: m.id, paused: true } });
    } };
    return hand as unknown as Worker;
  });
  try {
    const store = Object.create(LivingStore.prototype) as LivingStore;
    const world = { ...sphere, planet: { ...WORLDS.wet, seed: 1244 } };
    store.choose({ order: [world], eyeKm: [[1, 0, 0]] } as never);
    store.choose({ order: [], eyeKm: [] } as never);
    pause(); await later();
    expect(calls).toMatchObject([{ job: 'globe' }, { step: 'drop' }]);
    expect(store.globe).toBeNull();
  } finally { stopWork(); }
});

it('uses a finished system job in the synchronous visit path', async () => {
  const spec = { seed: 10, mass: 1, age: 4, metals: 0 };
  supplyWorkers(() => {
    const hand = { onmessage(_: unknown) {}, terminate() {}, postMessage({ id }: CrewCall) {
      hand.onmessage({ data: { id, made: systemJobs.jobs.record.run(spec) } });
    } };
    return hand as unknown as Worker;
  });
  try {
    const made = await work().request(systemJobs, 'record', spec, 'preview');
    expect(systemOf({ ...spec })).toBe(made);
  } finally { stopWork(); }
});

it('warms a star with its inherited elements across sliced and one-shot surfaces', async () => {
  const richer = { ...solar, He: solar.He + .01, H: solar.H - .01 - solar.Na, Na: solar.Na * 2 };
  const ask: SurfaceAsk = { teff: 5500, logg: 4.4, feh: 0, elements: richer };
  const direct = starLight.jobs.surface.run(ask);
  expect(atOnce(starLight.jobs.surface.steps(ask)).light).toEqual(direct.light);
  expect(direct.light).not.toEqual(starLight.jobs.surface.run({ ...ask, elements: solar }).light);
  const sun: import('../../../src/engine/body/scene').Sphere = {
    id: 'A', position: [0, 0, 0], radiusM: SUN_M, temperatureK: 5772,
    star: { seed: 7, gravity: 274, day: 25 * DAY, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1], elements: richer },
  };
  const seen: SurfaceAsk[] = [];
  const jobs = new Jobs({ size: 2, stop() {}, async run(_, __, data) {
    seen.push(data as SurfaceAsk);
    return { light: new Float32Array(4) };
  } }, undefined, undefined, memory());
  await prepare(jobs, { sphere: sun }, 'going', new AbortController().signal);
  const info = sunStar(sun), expected = surfacesOf(sunLaws(info), info.logg, 0, richer);
  expect([...seen].sort((a, b) => b.teff - a.teff)).toEqual(expected);
  for (const item of expected) {
    expect(jobs.peek(starLight, 'surface', item)).toBeDefined();
    expect(jobs.peek(starLight, 'surface', { teff: item.teff, logg: item.logg, feh: item.feh })).toBeUndefined();
  }
});

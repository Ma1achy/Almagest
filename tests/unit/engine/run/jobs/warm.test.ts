import { simulateDeadlines } from './turn';
import { valueOf } from '../../../names/value';
import { systemJobs, systemOf } from '../../../../../src/engine/run/worlds/work';
import { handCount } from '../../../../../src/core/workers/cores';
import { READY, workerCrew, type CrewCall } from '../../../../../src/engine/run/jobs/crew';
import { arraysOf, Jobs, madeBytes } from '../../../../../src/engine/run/jobs/queue';
import { Memory, memoryBytes } from '../../../../../src/engine/run/memory/usage';
import { slices } from '../../../../../src/engine/run/memory/slices';
import { stopWork, supplyWorkers, work } from '../../../../../src/engine/run/jobs/index';
import { STEEP } from '../../../../../src/kinds/land/planet/giants/look';
import { layMap } from '../../../../../src/kinds/land/planet/giants/jobs/work';
import { globe } from '../../../../../src/makers/land/planet-sites/living/globe';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { hold } from '../../../../../src/makers/land/planet-sites/living/ground/relief';
import { keyOf } from '../../../../../src/makers/land/planet-sites/living/globe';
import { askLife, climateOf, planetPlan } from '../../../../../src/kinds/land/planet/requests';
import { lightTable, starLight } from '../../../../../src/kinds/cosmos/star/sun/light';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';

const source = { id: 'test', jobs: { work: { estimateMs: 1, remember: true, run: (n: number) => ({ n }) } } };
const memory = () => new Memory(memoryBytes(false), 60000, () => 0);
const later = async () => { await Promise.resolve(); await Promise.resolve(); };
const radiusM = 3.3895e6;
const digest = (made: object) => {
  const hash = createHash('sha256');
  arraysOf(made).forEach(buffer => hash.update(new Uint8Array(buffer)));
  return hash.digest('hex');
};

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
  vi.useFakeTimers(); const deadline = simulateDeadlines();
  try {
    const made: { sent: CrewCall[]; terminate: ReturnType<typeof vi.fn>; onmessage?: (e: unknown) => void }[] = [];
    const crew = workerCrew(() => {
      const sent: CrewCall[] = [], w = { sent, postMessage: (m: CrewCall) => sent.push(m), terminate: vi.fn() };
      made.push(w); return w;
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
  } finally { deadline.mockRestore(); vi.unstubAllGlobals(); vi.useRealTimers(); }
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

it('keeps the original globe and Saturn weather bytes', async () => {
  const file = Uint8Array.from(readFileSync(new URL('../../../../../src/kinds/land/planet/giants/maps/saturn.map', import.meta.url))).buffer;
  const saturn = valueOf(await layMap({ file, radiusKm: 60268, steep: STEEP }));
  const values = [digest(globe(WORLDS.wet, 6.2e6)), digest(saturn)];
  // source: Saturn's levels before optimisation; the globe under the climate with Cox-Munk seas and heat stored in the ground (1e7548866), the albedo of surface and air (be23ae971), the signed day (841c85435), no belt without cells (e2390aeed), winds held to the measured (36e18f6fa) and inflow held by its pressure (13fb5682e); in array order
  expect(values).toEqual([
    // source: the globe under winds whose belts are filled and whose inflow is held back, with the heat that a freezing sea stores and the snow of the land booked alone
    'bdae0af202eb1128e8b60d9d3deb25a34ad7440737d91dff7cdc6b2c3231770f',
    'c971e978d087fef84ffb5d41a3908da18dcb353bd82a04322ece84b5b1680407',
  ]);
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
    return w;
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

it('keeps the calibrated atmosphere bytes and only locates each band sample once', () => {
  const all = [2100, 4100, 5777, 34000].map(teff => starLight.jobs.surface.run({ teff, logg: 4.44, feh: -.2 }));
  let reads = 0;
  const bands = { channels: [[[.01, .1], [.44, .9]], [[.55, 1]], [[.8, .3], [100, .7]]] as [number, number][][], get z() { reads++; return .2; } };
  const table = lightTable(all, bands);
  // source: atmosphere.ts with the shared proton mass and Stefan–Boltzmann constant, four temperatures and five band samples
  expect(digest({ all, table })).toBe('5877f63f1e9256f0f85e4979569d4ef20d96c1f947361730487f25d9ac29d6e2');
  expect(reads).toBeLessThanOrEqual(5);
});

it('reuses weather after a globe crosses a worker boundary and keys each column by its own position', async () => {
  const planet = { ...WORLDS.wet, seed: 722 }, globe = {} as never, weather = new Uint8Array(4);
  const run = vi.fn(async (_: string, job: string) => job === 'globe' ? { globe } : job === 'weather' ? { weather } : { pages: [job] });
  const jobs = new Jobs({ size: 1, stop() {}, run }, undefined, undefined, memory());
  await climateOf(jobs, planet, radiusM, 'going');
  hold(keyOf(planet, radiusM), structuredClone(globe));
  expect((await climateOf(jobs, planet, radiusM, 'screen')).weather).toBe(weather);
  for (const x of [1, 0]) await askLife(jobs, { planet, radiusM, pages: {
    cells: [{ page: 0, step: 0 }], at: [[0, 0, 1], [x, 1 - x, 0]], side: 256, finest: 1,
  } }, 'screen');
  const jobsRun = run.mock.calls.map(c => c[1]);
  expect(jobsRun[0]).toBe('charter');
  expect(jobsRun.filter(job => job === 'globe' || job === 'pages')).toEqual(['globe', 'pages']);
  expect(jobsRun.filter(job => job === 'weather')).toHaveLength(1);
});

it('uses a finished system job in the synchronous visit path', async () => {
  const spec = { seed: 10, mass: 1, age: 4, metals: 0 };
  supplyWorkers(() => {
    const hand = { onmessage(_: unknown) {}, terminate() {}, postMessage({ id }: CrewCall) {
      hand.onmessage({ data: { id, made: systemJobs.jobs.record.run(spec) } });
    } };
    return hand;
  });
  try {
    const made = await work().request(systemJobs, 'record', spec, 'preview');
    expect(systemOf({ ...spec })).toBe(made);
  } finally { stopWork(); }
});

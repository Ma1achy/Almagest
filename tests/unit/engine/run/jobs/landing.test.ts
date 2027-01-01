import { expect, it } from 'vitest';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { slices } from '../../../../../src/engine/run/memory/slices';
import { ItemIndex } from '../../../../../src/engine/run/things/items';
import { Placer, placing, type PlaceAsk } from '../../../../../src/engine/run/things/place';
import { template } from '../../../../../src/kinds/shared/template/world';

it.each([100, 2])('gives 244587 visible pixels the next hand before 8 at %i ms', async estimateMs => {
  const sent: string[] = [];
  const jobs = new Jobs({ size: 1, stop() {}, ahead: () => !sent.length,
    async run(source) { sent.push(source); return {}; } });
  const place = { id: 'place', jobs: { tally: { estimateMs, run: () => ({}) } } };
  jobs.control('hidden');
  jobs.ask(place, 'tally', {}, 8);
  jobs.begin(place);
  const first = jobs.request({ id: 'galaxy', jobs: { first: { estimateMs: 100 } } }, 'first', {}, 'going', undefined, () => 244587);
  jobs.control('visible');
  await first;
  expect(sent[0], 'Compare projected lengths before the reason for visible work').toBe('galaxy');
  jobs.stop();
});

it('measures only time inside the worker across a pause', async () => {
  let ms = 0;
  const run = slices([{ id: 'land', jobs: { patch: { estimateMs: 2, run: () => ({}),
    *steps() { ms += 1; yield; ms += 2; return {}; } } } }], undefined, () => ms);
  await run({ id: 1, source: 'land', job: 'patch', data: {}, slices: true });
  ms += 900;
  expect((await run({ id: 1, step: 'resume' }))?.reply).toMatchObject({ ms: 3 });
});

it('projects each count and its cell with the same lens and keeps near ground first', () => {
  const kind = { ...template, place: { layers: [{ cellM: 100, reachM: 350 }], *items() {}, *tally() { return null; } } };
  const source = placing([kind]), placer = new Placer(new ItemIndex());
  const ground = { frame: 'a', body: 'a', seed: 2, radiusM: 6000000, gravity: 10, eyeM: [0, 0, 6000002] as [number, number, number] };
  const jobs = new Jobs({ size: 1, stop() {}, async run() { return {}; } });
  jobs.control('hidden');
  placer.tallies = true;
  const project = (focalPx: number) => {
    placer.update([kind], [ground], () => ({}), () => jobs, source, 0, focalPx);
    return [...jobs.wishes()].map(w => ({ px: w.askedPx, cell: (w.data as PlaceAsk).cell, job: w.job }));
  };
  const before = project(400), after = project(800);
  expect(before.length).toBeGreaterThan(4);
  expect(after.map(x => x.px)).toEqual(before.map(x => 2 * x.px));
  const cells = before.filter(x => x.job === 'cell');
  expect(before.filter(x => x.job === 'tally').map(x => x.px)).toEqual(cells.map(x => x.px));
  expect(cells[0]!.px).toBeGreaterThan(cells.at(-1)!.px);
  jobs.stop();
});

it('warns on a tenfold miss and uses the observed worker time for new work', async () => {
  const { makerMs, outsidePlan } = await import('../../../../../src/engine/run/jobs/measure');
  const { planetPlan } = await import('../../../../../src/kinds/land/planet/requests');
  const measured = [
    [planetPlan.jobs.patch.estimateMs, 1.1],
    [planetPlan.jobs.globe.estimateMs, 3713],
    [placing([]).jobs!.tally!.estimateMs, 3.51],
  ] as const;
  for (const [plan, actual] of measured) expect(outsidePlan(plan, actual), 'Set the plan within a factor of ten of measured worker time').toBe(false);
  expect(outsidePlan(100, 10)).toBe(false);
  expect(outsidePlan(101, 10)).toBe(true);
  const jobs = new Jobs({ size: 2, stop() {}, ahead: () => true, async run() {
    const made = {};
    makerMs.set(made, 21);
    return made;
  } });
  const source = { id: 'land', jobs: { patch: { estimateMs: 2 } } };
  await jobs.request(source, 'patch', { level: 1 }, 'screen');
  expect(jobs.status().ahead.makers[0]?.revise).toContain('factor of ten');
  jobs.control('hidden');
  const next = jobs.request(source, 'patch', { level: 1, i: 1 }, 'screen');
  expect(jobs.list()[0]?.estimateMs).toBe(21);
  expect([...jobs.wishes()][0]?.short).toBe(false);
  jobs.control('visible');
  await next;
  jobs.stop();
});

it('asks for the charter, the first work of a globe, by the live projected radius of the ground waiting for it', async () => {
  const { FlatBodies } = await import('../../../../../src/session/bodies');
  const { universeFrame } = await import('../../../../../src/core/physics/frames/coordinates');
  const { WORLDS } = await import('../../../../../src/makers/land/planet-sites/living/record');
  const { vi } = await import('vitest');
  const jobs = new Jobs({ size: 1, stop() {}, run: () => new Promise(() => {}) });
  const ground = new FlatBodies(() => {}, () => ({ ask() {}, stop() {} }), () => jobs);
  const level = ground.level();
  const planet = { ...WORLDS.wet, seed: 102948 }, radiusM = 6000000;
  const sphere = { radiusM, land: { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet } };
  const draw = (distanceM: number) => {
    ground.begin();
    const body = { sphere, own: universeFrame(), view: { focalPx: 400 }, distanceM };
    level.here(body as Parameters<typeof level.here>[0], {} as Parameters<typeof level.here>[1]);
    ground.end();
  };
  draw(radiusM * 2);
  await vi.dynamicImportSettled();
  expect([...jobs.wishes()]).toMatchObject([{ job: 'charter', askedPx: 200 }]);
  draw(radiusM);
  expect([...jobs.wishes()]).toMatchObject([{ job: 'charter', askedPx: 400 }]);
  jobs.stop();
});

it('keeps short patch rows together up to the slice budget and yields partial results immediately', async () => {
  const { SHORT_MS } = await import('../../../../../src/engine/run/jobs/queue');
  let ms = 0;
  const run = slices([{ id: 'land', jobs: { patch: { estimateMs: 2, sliceMs: () => SHORT_MS, run: () => ({}),
    *steps() { ms++; yield; ms++; yield { rows: 2 }; ms += SHORT_MS; yield; return { rows: 3 }; } } } }], undefined, () => ms);
  const first = await run({ id: 3, source: 'land', job: 'patch', data: {}, slices: true });
  expect(first?.reply).toMatchObject({ paused: true, part: { rows: 2 } });
  const resume = () => run({ id: 3, step: 'resume' });
  expect((await resume())?.reply).toMatchObject({ paused: true });
  expect((await resume())?.reply).toMatchObject({ made: { rows: 3 }, ms: 2 + SHORT_MS });
});

it('reclassifies queued cells on the next picture once their maker reports its cost', async () => {
  const { makerMs } = await import('../../../../../src/engine/run/jobs/measure');
  const jobs = new Jobs({ size: 1, stop() {}, ahead: () => true, async run() {
    const made = {};
    jobs.control('hidden');
    makerMs.set(made, 1);
    return made;
  } });
  const source = { id: 'place', jobs: { cell: { estimateMs: 100, run: () => ({}) } } };
  jobs.control('hidden');
  jobs.ask(source, 'cell', 1, 8);
  jobs.begin(source);
  expect([...jobs.wishes()][0]?.short).toBe(false);
  const first = jobs.request(source, 'cell', 2, 'screen', undefined, () => 40);
  jobs.control('visible');
  await first;
  jobs.control('hidden');
  jobs.ask(source, 'cell', 1, 8);
  jobs.begin(source);
  expect([...jobs.wishes()][0]?.short).toBe(true);
  jobs.stop();
});

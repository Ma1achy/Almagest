import { expect, it, vi } from 'vitest';
import { Passing } from '../../../../src/engine/run/level/passing';
import { universeFrame } from '../../../../src/core/physics/frames/coordinates';
import { atOnce } from '../../../../src/makers/cosmos/galaxy/slices';
import { charterSteps } from '../../../../src/makers/land/planet-sites/living/globe';
import { WORLDS } from '../../../../src/makers/land/planet-sites/living/record';
import { reasonOf } from '../../../../src/engine/run/jobs/priority';
import { Jobs } from '../../../../src/engine/run/jobs/queue';
import { drawnMaker } from '../../../../src/kinds/land/planet/land/page/maker';
import type { FeetAsk } from '../../../../src/kinds/land/planet/requests';
import { groundJobs, type PageJob } from '../../../../src/kinds/land/planet/land/page/work';
import type { GroundView } from '../../../../src/kinds/land/planet/land/ground/ask';
import { FlatBodies } from '../../../../src/session/bodies';
import { SIDE } from '../../../../src/session/things/ground';

it('makes the first ground of a goal while the eye is elsewhere, tells its height, and draws that ground in the first picture there', async () => {
  const planet = { ...WORLDS.wet, seed: 102951 }, radiusM = 6e6, own = universeFrame();
  const land = { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet }, charter = atOnce(charterSteps(planet, radiusM));
  const jobs = new Jobs({ size: 2, stop() {}, ahead: () => true, async run<T>(_: string, job: string, data: unknown) {
    if (job === 'charter') return charter as T;
    if (job === 'feet') return groundJobs.feet.run(data as FeetAsk) as T;
    return new Promise<T>(() => {});
  } });
  const bodies = new FlatBodies(() => {}, () => drawnMaker(SIDE, jobs), () => jobs), level = bodies.level();
  const view: GroundView = { eye: [6000.002, 0, 0], axes: [[0, 1, 0], [0, 0, 1], [1, 0, 0]], focalPx: 400, widthPx: 600, heightPx: 400 };
  bodies.preload({ frame: own.id, land, radiusM, asked: { address: '10/35/-9/-16/0>9/0/1/1/69>A1', moment: 0n }, view });
  let nowS = 1;
  await vi.waitFor(() => {
    bodies.begin([], new Passing(nowS += 1 / 60));
    bodies.end();
    expect(bodies.opened?.heightM).toBeDefined();
  }, 20_000);
  const { eyeKm, heightM } = bodies.opened!;
  expect(eyeKm).toEqual(view.eye);
  bodies.begin([], new Passing(nowS += 1 / 60));
  const standing = { ...view, eye: [view.eye[0] + heightM! / 1000, 0, 0] as GroundView['eye'] };
  const body = { sphere: { radiusM, land }, own, view: standing, distanceM: radiusM, place: { galaxy: '10/35/-9/-16/0', star: [9, 0, 1, 1, 69] as const, body: 'A1' } };
  const drawn = [...level.here(body as Parameters<typeof level.here>[0], {} as Parameters<typeof level.here>[1]) ?? []];
  bodies.end();
  expect(drawn.length, 'no picture without ground').toBeGreaterThan(0);
  expect(Math.abs(bodies.feet[0]!.heightM - heightM!)).toBeLessThan(.01);
}, 60_000);

it('asks for the first pages of a goal as soon as its land is there, and not with the next picture', async () => {
  const asked: string[] = [], jobs = new Jobs({ size: 2, stop() {}, ahead: () => true, async run<T>(_: string, job: string) { asked.push(job); return new Promise<T>(() => {}); } });
  const bodies = new FlatBodies(() => {}, () => drawnMaker(SIDE, jobs), () => jobs), radiusM = 1.7e6;
  const view: GroundView = { eye: [5000, 0, 0], axes: [[0, 1, 0], [0, 0, 1], [1, 0, 0]], focalPx: 400, widthPx: 600, heightPx: 400 };
  bodies.preload({ frame: 'moon', land: { seed: 3, gravity: 1.6, oldestGyr: 4 }, radiusM, asked: { address: '10/35/-9/-16/0>9/0/1/1/69>A1', moment: 0n }, view });
  await new Promise(done => { setTimeout(done, 20); });
  expect(asked.length).toBeGreaterThan(0);
  expect(new Set(asked)).toEqual(new Set(['patch']));
}, 20_000);

it('tells the height of a goal that stands too high for the column to its feet, from the six widest pages alone', async () => {
  const planet = { ...WORLDS.wet, seed: 102951 }, radiusM = 6e6, own = universeFrame();
  const land = { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet }, charter = atOnce(charterSteps(planet, radiusM));
  const made: number[] = [];
  const jobs = new Jobs({ size: 2, stop() {}, ahead: () => true, async run<T>(_: string, job: string, data: unknown) {
    if (job === 'charter') return charter as T;
    if (job !== 'preview') return new Promise<T>(() => {});
    made.push((data as PageJob).level);
    return groundJobs.preview.run(data as PageJob) as T;
  } });
  const bodies = new FlatBodies(() => {}, () => drawnMaker(SIDE, jobs), () => jobs);
  const view: GroundView = { eye: [17_400, 0, 0], axes: [[0, 1, 0], [0, 0, 1], [1, 0, 0]], focalPx: 400, widthPx: 600, heightPx: 400 };
  bodies.preload({ frame: own.id, land, radiusM, asked: { address: '10/35/-9/-16/0>9/0/1/1/69>A1', moment: 0n }, view });
  let nowS = 1;
  await vi.waitFor(() => {
    bodies.begin([], new Passing(nowS += 1 / 60));
    bodies.end();
    expect(bodies.opened?.heightM).toBeDefined();
  }, 20_000);
  expect(bodies.opened!.eyeKm).toEqual(view.eye);
  expect(made.slice(0, 6), 'the widest pages come first').toEqual([0, 0, 0, 0, 0, 0]);
}, 60_000);

it('draws nothing of a world it comes back to, by whatever way, until the column under the eye is there', async () => {
  const planet = { ...WORLDS.wet, seed: 102951 }, radiusM = 6e6, own = universeFrame();
  const land = { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet }, charter = atOnce(charterSteps(planet, radiusM));
  let release = () => {}, column = 0;
  const held = new Promise<void>(done => { release = done; });
  const jobs = new Jobs({ size: 2, stop() {}, ahead: () => true, async run<T>(_: string, job: string, data: unknown) {
    if (job === 'charter') return charter as T;
    if (job !== 'feet') return new Promise<T>(() => {});
    const ask = data as FeetAsk;
    if (ask.names.some(({ level }) => level)) { column++; await held; }
    return groundJobs.feet.run(ask) as T;
  } });
  const maker = drawnMaker(SIDE, jobs), bodies = new FlatBodies(() => {}, () => maker, () => jobs), level = bodies.level();
  const place = { galaxy: '10/35/-9/-16/0', star: [9, 0, 1, 1, 69] as const, body: 'A1' };
  const view: GroundView = { eye: [6005, 0, 0], axes: [[0, 1, 0], [0, 0, 1], [1, 0, 0]], focalPx: 400, widthPx: 600, heightPx: 400 };
  let nowS = 1;
  const picture = () => {
    bodies.begin([], new Passing(nowS += 1 / 60));
    const drawn = [...level.here({ sphere: { radiusM, land }, own, view, distanceM: radiusM, place } as Parameters<typeof level.here>[0], {} as Parameters<typeof level.here>[1]) ?? []];
    bodies.end();
    return drawn;
  };
  await vi.waitFor(() => { expect(picture()).toEqual([]); expect(column).toBe(1); }, 20_000);
  for (let n = 0; n < 5; n++) expect(picture()).toEqual([]);
  release();
  let first: ReturnType<typeof picture> = [];
  await vi.waitFor(() => { first = picture(); expect(first.length).toBeGreaterThan(0); }, 20_000);
  const finest = (drawn: ReturnType<typeof picture>) => Math.max(...drawn.filter(({ patch }) => patch.slot >= 0).map(({ patch }) => patch.name.level)), atFirst = finest(first);
  expect(atFirst).toBeGreaterThan(8);
  for (let n = 0; n < 6; n++) { await new Promise(done => setTimeout(done, 10)); expect(finest(picture()), 'no page of the column comes after the first picture').toBe(atFirst); }
}, 60_000);

it('makes the landing view of an expected place behind all else, one place after another, has it ready at the press, and gives it up when the expectation changes', async () => {
  const radiusM = 6e6, own = universeFrame(), planets = [102951, 102949].map(seed => ({ ...WORLDS.wet, seed }));
  const lands = planets.map(planet => ({ seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet })), asked: { job: string; seed: number }[] = [], dropped: string[] = [];
  let stuck = -1;
  const jobs = new Jobs({ size: 4, stop() {}, ahead: () => true, async run<T>(_: string, job: string, data: unknown) {
    const ask = data as PageJob & { planet?: typeof planets[number] }, { seed } = ask.planet ?? ask.land!.planet!;
    asked.push({ job, seed });
    if (seed === stuck) return new Promise<T>(() => {});
    if (job === 'charter') return atOnce(charterSteps(ask.planet!, radiusM)) as T;
    if (job === 'feet') return groundJobs.feet.run(data as FeetAsk) as T;
    if (job === 'preview') return groundJobs.preview.run(ask) as T;
    return new Promise<T>(() => {});
  } });
  const request = jobs.request.bind(jobs), reasons = new Set<string>();
  jobs.request = ((source, job, data, reason, signal, px) => {
    reasons.add(reasonOf(reason));
    signal?.addEventListener('abort', () => { dropped.push(job); });
    return request(source, job, data, reason, signal, px);
  }) as typeof jobs.request;
  const bodies = new FlatBodies(() => {}, () => drawnMaker(SIDE, jobs), () => jobs);
  const view: GroundView = { eye: [6000.002, 0, 0], axes: [[0, 1, 0], [0, 0, 1], [1, 0, 0]], focalPx: 100, widthPx: 150, heightPx: 100 };
  const wishes = lands.map((land, n) => ({ frame: own.id + n, land, radiusM, asked: { address: '10/35/-9/-16/0>9/0/1/1/69>A' + (n + 1), moment: 0n }, view }));
  let nowS = 1;
  const picture = () => { bodies.begin([], new Passing(nowS += 1 / 60)); bodies.end(); };
  stuck = planets[1]!.seed;
  bodies.expect(wishes);
  await vi.waitFor(() => { picture(); expect(asked.some(({ seed }) => seed === stuck)).toBe(true); }, { timeout: 60_000, interval: 5 });
  expect([...reasons], 'nothing of it goes before what is wanted now').toEqual(['chosen']);
  const made = asked.filter(({ job }) => job === 'preview').length;
  expect(made, 'the nearest in time is whole before the next one is begun').toBeGreaterThan(50);
  bodies.expect([wishes[0]!]);
  expect(dropped).toContain('charter');
  asked.length = 0;
  bodies.preload(wishes[0]!);
  picture();
  expect(bodies.opened?.heightM, 'the height is told in the first picture after the press').toBeDefined();
  expect(asked.filter(({ job }) => job !== 'relief' && job !== 'climate'), 'and nothing of its first ground is made again').toEqual([]);
}, 90_000);

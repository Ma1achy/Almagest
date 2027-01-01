import type { GroundView } from '../../../../../src/kinds/land/planet/land/ground/ask';
import { Passing } from '../../../../../src/engine/run/level/passing';
import { expect, it, vi } from 'vitest';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { atOnce } from '../../../../../src/makers/cosmos/galaxy/slices';
import { groundClimateSteps, charterSteps, globeSteps } from '../../../../../src/makers/land/planet-sites/living/globe';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { drawnMaker } from '../../../../../src/kinds/land/planet/land/page/maker';
import type { FeetAsk } from '../../../../../src/kinds/land/planet/requests';
import { groundJobs, type PageJob } from '../../../../../src/kinds/land/planet/land/page/work';
import type { Patch } from '../../../../../src/kinds/land/planet/land/ground/patch';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { globeSoon } from '../../../../../src/session/deep-field/globe';
import { held } from '../../../../../src/makers/land/planet-sites/living/ground/relief';
import { FlatBodies } from '../../../../../src/session/bodies';
import { SIDE, type GroundDelivery } from '../../../../../src/session/things/ground';
import { landingTiles } from '../../../../../src/session/things/landing';

const view: GroundView = { eye: [6000.002, 0, 0], axes: [[0, 1, 0], [0, 0, 1], [1, 0, 0]], focalPx: 400, widthPx: 600, heightPx: 400 };

it('stays a plain ball until the charter of its world is there, draws the ground of that at once, and passes to the finished world when it comes', async () => {
  const calls: string[] = [], pages: GroundDelivery[] = [], answers = new Map<string, (made: object) => void>();
  let late: (() => void) | undefined, withheld = '';
  const jobs = new Jobs({ size: 4, stop() {}, ahead: () => true, async run<T>(_: string, job: string, data: unknown) {
    calls.push(job);
    if (job === 'feet') return groundJobs.feet.run(data as FeetAsk) as T;
    if (job === 'preview' || job === 'patch') return groundJobs[job].run(data as PageJob) as T;
    return new Promise<T>(done => { answers.set(job, made => { done(made as T); }); });
  } });
  const bodies = new FlatBodies(batch => pages.push(...batch ?? []), () => {
    const maker = drawnMaker(SIDE, jobs);
    return { ...maker, ask(job, done, ...rest) {
      const first = !withheld && !!job.preview && !job.preview.air && job.level > 2;
      if (first) withheld = JSON.stringify([job.face, job.level, job.i, job.j]);
      return maker.ask(job, first ? (...made) => { late = () => { done(...made); }; } : done, ...rest);
    } };
  }, () => jobs);
  const level = bodies.level();
  const planet = { ...WORLDS.wet, seed: 102949 }, radiusM = 6000000;
  const sphere = { radiusM, land: { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet } };
  const charter = atOnce(charterSteps(planet, radiusM)), climate = atOnce(groundClimateSteps(planet, radiusM, charter)), globe = atOnce(globeSteps(planet, radiusM, { ...charter, ...climate }));
  const own = universeFrame();
  let nowS = 1, eye: GroundView['eye'] = [...view.eye];
  async function draw() {
    bodies.begin([], new Passing(nowS += 1 / 60));
    const body = { sphere, own, view: { ...view, eye }, distanceM: radiusM, place: { galaxy: '10/35/-9/-16/0', star: [9, 0, 1, 1, 69] as const, body: 'A1' } };
    const drawn = [...level.here(body as Parameters<typeof level.here>[0], {} as Parameters<typeof level.here>[1]) ?? []];
    bodies.end();
    await vi.dynamicImportSettled();
    return drawn;
  }
  const until = async (isThere: (drawn: Awaited<ReturnType<typeof draw>>) => boolean) => {
    for (let k = 0; k < 1000; k++) if (isThere(await draw())) return true;
    return false;
  };
  expect(await draw()).toEqual([]);
  expect(await draw()).toEqual([]);
  expect(calls).toEqual(['charter']);
  answers.get('charter')!(charter);
  expect(await until(drawn => drawn.length > 0), 'ground from the charter alone').toBe(true);
  const first = bodies.feet[0]!.heightM;
  expect(held(planet, radiusM)).toBeUndefined();
  expect(calls.filter(job => job === 'charter')).toHaveLength(1);
  expect(calls.slice(0, 3).sort(), 'the climate goes on beside the first ground').toEqual(['charter', 'climate', 'feet']);
  expect(calls).not.toContain('patch');
  expect(calls).not.toContain('relief');
  expect(await until(() => calls.includes('preview')), 'finer pages').toBe(true);
  await until(() => !bodies.late);
  expect(Math.abs(bodies.feet[0]!.heightM - first), 'the ground at the feet stands in the first picture of ground where it stays').toBeLessThan(1);
  await vi.waitFor(() => { expect(answers.has('climate')).toBe(true); });
  expect(calls).not.toContain('globe');
  expect((await draw())[0]!.bare, 'ground without a climate shows no cover').toBe(1);
  answers.get('climate')!(climate);
  const bare = [1];
  expect(await until(drawn => { bare.push(drawn[0]!.bare!); return bare.at(-1) === 0; }), 'its cover comes, ' + JSON.stringify(bodies.standingFrom)).toBe(true);
  for (const [k, share] of bare.entries()) if (k) { expect(share).toBeLessThanOrEqual(bare[k - 1]!); expect(bare[k - 1]! - share, 'and never at a stroke').toBeLessThan(.05); }
  expect(late, 'a page made without the climate is still on its way').toBeDefined();
  expect(await until(() => !Object.values(bodies.standingFrom).some(({ pages }) => 'form' in pages)), 'ground under deep water gets the climate too, last').toBe(true);
  late!();
  for (let step = 1; step <= 60; step++) {
    const turned = step * 2e-4;
    eye = [view.eye[0] * Math.cos(turned), view.eye[0] * Math.sin(turned), 0];
    for (const { bare, patch } of await draw()) {
      expect(bare, 'ground that comes later has its cover at once').toBe(0);
      expect(patch.slot).toBeDefined();
    }
    for (const { pages } of Object.values(bodies.standingFrom)) expect(pages, 'and none of it is from before the climate').not.toHaveProperty('form');
    const [feet] = bodies.feet;
    expect(feet!.eye).toEqual(eye);
    expect(Math.abs(feet!.heightM)).toBeLessThan(2e4);
  }
  await vi.waitFor(() => { expect(answers.has('globe')).toBe(true); });
  answers.get('globe')!({ globe });
  await vi.waitFor(() => { expect(held(planet, radiusM)).toBe(globe); });
  expect(await until(() => calls.includes('patch')), 'pages of the finished world').toBe(true);
  expect(calls.filter(job => job === 'globe')).toHaveLength(1);
  expect(calls).not.toContain('weather');
  jobs.stop();
}, 100_000);

it('starts the solve of a chosen world before a single frame and asks for it once when it becomes visible', async () => {
  const calls: string[] = [];
  const jobs = new Jobs({ size: 4, stop() {}, ahead: () => true, async run(_, job) {
    calls.push(job);
    return new Promise<never>(() => {});
  } });
  const bodies = new FlatBodies(() => {}, () => drawnMaker(SIDE, jobs), () => jobs);
  const planet = { ...WORLDS.wet, seed: 102950 }, radiusM = 6000000;
  const land = { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet };
  const own = universeFrame();
  const wish = { frame: own.id, radiusM, land, asked: { address: '10/35/-9/-16/0>9/0/1/1/69>A1', moment: 0n } };
  bodies.preload(wish);
  bodies.preload(wish);
  await vi.dynamicImportSettled();
  expect(calls).toEqual(['charter']);
  bodies.begin([], new Passing(1));
  const level = bodies.level();
  const body = { sphere: { land, radiusM }, own, view, distanceM: radiusM };
  level.here(body as Parameters<typeof level.here>[0], {} as Parameters<typeof level.here>[1]);
  bodies.end();
  await vi.dynamicImportSettled();
  expect(calls).toEqual(['charter']);
  jobs.stop();
});

it('joins the requested climate when a dated face wants the globe while landing', async () => {
  const calls: string[] = [];
  const jobs = new Jobs({ size: 4, stop() {}, async run(_, job) {
    calls.push(job);
    throw new Error('withheld climate');
  } });
  const planet = { ...WORLDS.wet, seed: 102951 };
  const answers = await Promise.all([globeSoon(planet, 6000000, undefined, jobs), globeSoon(planet, 6000000, undefined, jobs)]);
  expect(calls).toEqual(['charter']);
  for (const answer of answers) expect(answer).toMatchObject({ ok: false, error: { kind: 'not-loaded', face: 'climate' } });
  expect(held(planet, 6000000)).toBeUndefined();
  jobs.stop();
});

it('passes a resolved star to the hand only for the same universe, star and date', async () => {
  const { pluggedNews } = await import('../../../../../src/session/plug/jobs');
  const { starNote, questionKey } = await import('../../../../../src/search/distance/notes');
  const { readStar } = await import('../../../../../src/search/distance/service');
  const { NONE } = await import('../../../../../src/universe/common');
  const ask = { address: '10/35/-9/-16/0>9/0/1/1/69', seed: 17, moment: 0n, how: NONE };
  const reading = { unitPc: 1, star: { in: [9, 0, 1, 1, 69], seed: 5, light: 1, metals: 0, age: 4, massSun: 1, at: [0, 0, 0] } };
  expect(starNote(ask)).toBeUndefined();
  await pluggedNews()('catalogue star', { key: questionKey(ask), reading });
  expect(starNote(ask)?.reading).toBe(reading);
  expect(await readStar(ask)).toMatchObject({ ok: true, value: reading });
  expect(starNote({ ...ask, moment: 1n })).toBeUndefined();
  expect(starNote({ ...ask, seed: 16 })).toBeUndefined();
  expect(starNote({ ...ask, address: '10/35/-9/-16/0>9/0/1/1/68' })).toBeUndefined();
});

it('raises an unstarted forecast to screen priority without asking twice', async () => {
  const calls: string[] = [];
  const jobs = new Jobs({ size: 1, stop() {}, async run(_, job) {
    calls.push(job);
    return new Promise<never>(() => {});
  } });
  jobs.control('hidden');
  const bodies = new FlatBodies(() => {}, () => drawnMaker(SIDE, jobs), () => jobs);
  const planet = { ...WORLDS.wet, seed: 102952 }, radiusM = 6000000;
  const land = { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet };
  const own = universeFrame();
  bodies.preload({ frame: own.id, radiusM, land, asked: { address: '10/35/-9/-16/0>9/0/1/1/69>A1', moment: 0n } });
  bodies.begin([], new Passing(1));
  const level = bodies.level();
  const body = { sphere: { land, radiusM }, own, view, distanceM: radiusM };
  level.here(body as Parameters<typeof level.here>[0], {} as Parameters<typeof level.here>[1]);
  bodies.end();
  await vi.dynamicImportSettled();
  jobs.control('visible');
  await vi.dynamicImportSettled();
  expect(calls[0]).toBe('charter');
  expect(calls.filter(job => job === 'charter')).toHaveLength(1);
  jobs.stop();
});

it('predicts the entire path before adjacent pages and waits for the last height blend to report settlement', async () => {
  const { Landing, forecastPages } = await import('../../../../../src/session/things/landing');
  const { PageTable } = await import('../../../../../src/kinds/land/planet/land/page/table');
  const { FACES, root } = await import('../../../../../src/kinds/land/planet/land/page/first');
  const table = new PageTable(256), landing = new Landing(), radiusM = 6000000;
  for (const face of FACES) table.take(root(face), 1);
  const path = landingTiles(radiusM, view.eye);
  const neighbour = { name: root(1), slot: table.find(root(1)) };
  expect([...forecastPages(table, radiusM, { ...view, eye: [20000, 0, 0] }, [neighbour])]).toEqual([neighbour]);
  expect([...forecastPages(table, radiusM, view, [neighbour])].map(p => p.name)).toEqual([...path, neighbour.name]);
  const slots = path.map(name => table.take(name, 1));
  landing.follow(table, { radiusM: radiusM }, view, 1, undefined, undefined, 1, slot => slot !== slots.at(-1));
  expect(landing.report()).toMatchObject({ share: 1, settled: undefined });
  landing.follow(table, { radiusM: radiusM }, view, 1.25, undefined, undefined, 2, () => true);
  expect(landing.report().settled).toEqual({ frame: 2, ms: 250 });
});

it('counts a height move larger than a pixel and finishes on the exact settled grid', async () => {
  const { GroundTerms } = await import('../../../../../src/session/things/terms');
  const { patchMesh } = await import('../../../../../src/session/things/ground');
  const { groundSamples } = await import('../../../../../src/kinds/land/planet/land/page/samples');
  const { FADE } = await import('../../../../../src/kinds/land/planet/land/page/table');
  const { root } = await import('../../../../../src/kinds/land/planet/land/page/first');
  const planet = WORLDS.wet, radiusM = 6000000, tile = root(0);
  const land = { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet };
  const page = groundJobs.patch.run({ land, radiusM, ...tile, side: SIDE }).page as Patch;
  const pointsM = patchMesh(radiusM, tile, page);
  const from = { ...groundSamples(land, radiusM, tile, page, pointsM), pointsM };
  const high = { ...page, heightM: page.heightM.map(h => h + 1000) };
  const raised = patchMesh(radiusM, tile, high);
  const to = { ...groundSamples(land, radiusM, tile, high, raised), pointsM: raised };
  const terms = new GroundTerms();
  terms.begin(0, from, to, view, 0);
  expect(terms.moves).toBe(1);
  expect(terms.largestPx).toBeGreaterThan(1);
  let grid = from;
  terms.advance(FADE / 2, (_, current) => { grid = current; });
  const mid = Math.floor(pointsM.length / 2);
  expect(grid.pointsM[mid]![0]).toBeCloseTo((from.pointsM[mid]![0] + to.pointsM[mid]![0]) / 2);
  terms.advance(FADE, (_, current) => { grid = current; });
  expect(grid).toBe(to);
  expect(terms.moving).toBe(0);
});

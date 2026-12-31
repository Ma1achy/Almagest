import type { GroundView } from '../../../../../src/kinds/land/planet/land/ground/ask';
import { expect, it, vi } from 'vitest';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { drawnMaker } from '../../../../../src/kinds/land/planet/land/page/maker';
import { groundJobs, type PageJob } from '../../../../../src/kinds/land/planet/land/page/work';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { globeSoon } from '../../../../../src/session/deep-field/globe';
import { held } from '../../../../../src/makers/land/planet-sites/living/ground/relief';
import { FlatBodies } from '../../../../../src/session/bodies';
import { SIDE, type GroundDelivery } from '../../../../../src/session/things/ground';
import { landingTiles } from '../../../../../src/session/things/landing';

const view: GroundView = { eye: [6000.002, 0, 0], axes: [[0, 1, 0], [0, 0, 1], [1, 0, 0]], focalPx: 400, widthPx: 600, heightPx: 400 };

it('makes six faces in one job then one patch per level under the eye without waiting on any source or climate', async () => {
  const calls: string[] = [], pages: GroundDelivery[] = [];
  const jobs = new Jobs({ size: 4, stop() {}, ahead: () => true, async run(_, job, data) {
    calls.push(job);
    if (job === 'form') return groundJobs.form.run(data as PageJob);
    if (job === 'preview') return groundJobs.preview.run(data as PageJob);
    return new Promise<never>(() => {});
  } });
  const bodies = new FlatBodies(batch => pages.push(...batch ?? []), () => drawnMaker(SIDE, jobs), () => jobs);
  const level = bodies.level();
  const planet = { ...WORLDS.wet, seed: 102949 }, radiusM = 6000000;
  const sphere = { radiusM, land: { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet } };
  const own = universeFrame();
  async function draw(nowS: number) {
    bodies.begin([], nowS);
    const body = { sphere, own, view, distanceM: radiusM };
    level.here(body as Parameters<typeof level.here>[0], {} as Parameters<typeof level.here>[1]);
    bodies.end();
    await vi.dynamicImportSettled();
  }
  await draw(1);
  expect(calls[0]).toBe('form');
  expect(pages.map(p => p.name.face)).toEqual([0, 1, 2, 3, 4, 5]);
  await draw(2);
  const path = landingTiles(radiusM, view.eye);
  expect(calls.filter(job => job === 'preview').length, 'every level the picture needs is asked for at once').toBeGreaterThan(path.length);
  expect(calls.filter(job => job !== 'preview').sort()).toEqual(['form', 'globe', 'season']);
  expect(pages.slice(6, 6 + path.length).map(p => p.name), 'the ground under the eye comes first').toEqual(path);
  for (const { page } of pages) {
    expect(page).toMatchObject({ stage: 'form' });
    if ('heightM' in page) for (const h of page.heightM) expect(page.lowM <= h && h <= page.highM).toBe(true);
  }
  expect(held(planet, radiusM)).toBeUndefined();
  await draw(3);
  expect(bodies.landings[0]).toMatchObject({ readyOnArrival: 0, first: { 0: { frame: 2 }, 15: { frame: 3 } } });
  jobs.stop();
});

it('starts the chosen body before a single frame and spends no second job when it becomes visible', async () => {
  const calls: string[] = [], pages: GroundDelivery[] = [];
  const jobs = new Jobs({ size: 4, stop() {}, ahead: () => true, async run(_, job, data) {
    calls.push(job);
    if (job === 'form') return groundJobs.form.run(data as PageJob);
    return new Promise<never>(() => {});
  } });
  const bodies = new FlatBodies(batch => pages.push(...batch ?? []), () => drawnMaker(SIDE, jobs), () => jobs);
  const planet = { ...WORLDS.wet, seed: 102950 }, radiusM = 6000000;
  const land = { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet };
  const own = universeFrame();
  const wish = { frame: own.id, radiusM, land, asked: { address: '10/35/-9/-16/0>9/0/1/1/69>A1', moment: 0n } };
  bodies.preload(wish);
  bodies.preload(wish);
  await vi.dynamicImportSettled();
  expect(pages).toHaveLength(6);
  bodies.begin([], 1);
  const level = bodies.level();
  const body = { sphere: { land, radiusM }, own, view, distanceM: radiusM };
  level.here(body as Parameters<typeof level.here>[0], {} as Parameters<typeof level.here>[1]);
  bodies.end();
  await vi.dynamicImportSettled();
  expect(calls.filter(job => job === 'form')).toHaveLength(1);
  expect(bodies.landings[0]).toMatchObject({ readyOnArrival: 6, first: { 0: { frame: 1 } } });
  jobs.stop();
});

it('joins the requested climate when a dated face wants the globe while landing', async () => {
  const calls: string[] = [];
  const jobs = new Jobs({ size: 4, stop() {}, async run(_, job) {
    calls.push(job);
    throw new Error('withheld climate');
  } });
  const planet = { ...WORLDS.wet, seed: 102951 };
  const answers = await Promise.all([globeSoon(planet, 6000000, jobs), globeSoon(planet, 6000000, jobs)]);
  expect(calls).toEqual(['globe']);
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

it('raises an unstarted forecast to screen priority before the globe can occupy the last hand', async () => {
  const calls: string[] = [];
  const jobs = new Jobs({ size: 1, stop() {}, async run(_, job, data) {
    calls.push(job);
    if (job === 'form') return groundJobs.form.run(data as PageJob);
    return new Promise<never>(() => {});
  } });
  jobs.control('hidden');
  const bodies = new FlatBodies(() => {}, () => drawnMaker(SIDE, jobs), () => jobs);
  const planet = { ...WORLDS.wet, seed: 102952 }, radiusM = 6000000;
  const land = { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet };
  const own = universeFrame();
  bodies.preload({ frame: own.id, radiusM, land, asked: { address: '10/35/-9/-16/0>9/0/1/1/69>A1', moment: 0n } });
  bodies.begin([], 1);
  const level = bodies.level();
  const body = { sphere: { land, radiusM }, own, view, distanceM: radiusM };
  level.here(body as Parameters<typeof level.here>[0], {} as Parameters<typeof level.here>[1]);
  bodies.end();
  await vi.dynamicImportSettled();
  jobs.control('visible');
  await vi.dynamicImportSettled();
  expect(calls[0]).toBe('form');
  expect(calls.filter(job => job === 'form')).toHaveLength(1);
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
  landing.follow(table, radiusM, view, 1, undefined, undefined, 1, slot => slot !== slots.at(-1));
  expect(landing.report()).toMatchObject({ share: 1, settled: undefined });
  landing.follow(table, radiusM, view, 1.25, undefined, undefined, 2, () => true);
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
  const page = groundJobs.form.run({ land, radiusM }).pages[0]!;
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

it('uses the visible patch budget for a whole surface gaining terms in one frame', async () => {
  const { FlatGround } = await import('../../../../../src/session/things/ground');
  const { FlatScene } = await import('../../../../../src/engine/render/debug-picture/scene');
  const planet = { ...WORLDS.wet, seed: 102953 }, radiusM = 6000000;
  const land = { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet };
  const { map, pages } = groundJobs.form.run({ land, radiusM });
  const out = new FlatScene();
  const looking: GroundView = { eye: [0, 0, 6020], axes: [[1, 0, 0], [0, -1, 0], [0, 0, 1]], focalPx: 800, widthPx: 1512, heightPx: 945 };
  // the floor of a deep sea is seen and not asked for once the form of the world is known, but asked for like all other ground before
  let count = 0, budget = 0, lacking = 0;
  const ground = new FlatGround(land, radiusM, () => {}, {
    stop() {},
    ask(job, done) {
      count++;
      if (job.preview) done(pages[job.face]!, 0);
    },
  });
  ground.terms.preview = map;
  for (let level = 0; level <= landingTiles(radiusM, looking.eye).length; level++) {
    count = 0;
    lacking = Math.max(lacking, ground.select(looking).filter(({ slot }) => slot < 0).length);
    ground.end();
    budget = Math.max(budget, count);
    if (!ground.late) break;
  }
  expect(ground.count + ground.beneath).toBeGreaterThan(budget);
  ground.terms.preview = undefined;
  count = 0;
  ground.draw(out, 0, looking);
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThanOrEqual(Math.max(budget, lacking) + landingTiles(radiusM, looking.eye).length);
  ground.close();
});

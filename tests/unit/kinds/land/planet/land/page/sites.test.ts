import { expect, it } from 'vitest';
import { designNamed } from '../../../../../../../src/session/worlds/design';
import { groundJobs, type PageJob } from '../../../../../../../src/kinds/land/planet/land/page/work';
import { drawnMaker } from '../../../../../../../src/kinds/land/planet/land/page/maker';
import { Jobs, type JobPlan } from '../../../../../../../src/engine/run/jobs/queue';
import { planetPlan } from '../../../../../../../src/kinds/land/planet/requests';
import { patchMesh, SIDE } from '../../../../../../../src/session/things/ground';
import { groundSamples } from '../../../../../../../src/kinds/land/planet/land/page/samples';
import { memoryBytes } from '../../../../../../../src/engine/run/memory/usage';
import { CELLS, direction, nodeAt, texelM } from '../../../../../../../src/core/math/geometry/cube';
import { siteOf } from '../../../../../../../src/makers/land/planet-sites/site-place';
import { recordedSite } from '../../../../../../../src/makers/land/terrain/site';
import { PAINT_UM } from '../../../../../../../src/makers/land/planet-sites/land/paint';

function surface(id: string) {
  const design = designNamed(id)!;
  const { land, radiusM } = design.scene.spheres.find(s => s.id === design.body)!;
  return { land: land!, radiusM };
}

const europa = surface('kind-w-europa-ridges');
const tile = { face: 0, level: 15, i: 20107, j: 23799 };

it('opens the six faces of a recorded world together and keeps the dated surface heights on each drawn grid', async () => {
  const calls: PageJob[] = [];
  const jobs = new Jobs({ size: 4, stop() {}, async run(_, job, data) {
    calls.push(data as PageJob);
    if (job === 'form') return groundJobs.form.run(data as PageJob);
    expect(job).toBe((data as PageJob).relief ? 'relief' : 'patch');
    return groundJobs[job as 'relief' | 'patch'].run(data as PageJob);
  } });
  const maker = drawnMaker(SIDE, jobs);
  const first = await maker.first!(europa, 'screen', () => 100);
  expect(first.pages).toHaveLength(6);
  expect(calls).toHaveLength(1);
  for (const world of [europa, surface('kind-spring-air'), surface('kind-slot-canyon')]) {
    const { land, radiusM } = world;
    const ground = recordedSite(siteOf(land.made)!.site, PAINT_UM);
    const at = { ...tile, j: world === europa ? tile.j : 23831 };
    const page = await new Promise<Parameters<typeof groundSamples>[3]>((done, fail) => maker.ask({ ...world, ...at }, done, fail));
    expect(calls.at(-1)?.side).toBe(SIDE);
    const points = patchMesh(radiusM, at, page);
    for (const [n, p] of points.entries()) {
      const coord = (i: number, x: number) => nodeAt(at.level, CELLS * (i + x / SIDE));
      const up = direction(at.face, coord(at.i, n % (SIDE + 1)), coord(at.j, Math.floor(n / (SIDE + 1))));
      const [x, y] = ground.flat(up);
      expect(Math.hypot(...p) - radiusM).toBeCloseTo(ground.height(x, y, texelM(radiusM, at.level)), 7);
    }
  }
  const relief = await new Promise<Parameters<typeof groundSamples>[3]>((done, fail) =>
    maker.ask({ ...europa, ...tile, relief: true }, done, fail));
  expect('heightM' in relief && relief.relief).toBeInstanceOf(Float32Array);
  jobs.stop();
});

it('spreads a recorded site across four hands while keeping sibling pieces in one sector', () => {
  const hands: (number | undefined)[] = [];
  const jobs = new Jobs({ size: 4, stop() {}, run: (_, __, ___, ____, alone, sector) => {
    expect(alone).toBeUndefined();
    hands.push(sector);
    return new Promise(() => {});
  } });
  const maker = drawnMaker(SIDE, jobs);
  for (let n = 0; n < 4; n++) maker.ask({ ...europa, ...tile, i: tile.i - n }, () => {}, () => {});
  expect(hands).toHaveLength(4);
  expect(hands[0]).toBeTypeOf('number');
  expect(hands[0]).toBe(hands[1]);
  expect(hands[0]).not.toBe(hands[2]);
  maker.stop();
  jobs.stop();
});

it('keeps one copy of a river map that exceeds the per-hand allowance', () => {
  const river = surface('water-meander-air');
  // source: channels/scenes meander and region.ts allocate eight planes before cover and the height pyramid.
  expect(8 * 2048 ** 2 * Float32Array.BYTES_PER_ELEMENT).toBeGreaterThan(memoryBytes(false) / 3);
  const plans: JobPlan<PageJob>[] = [planetPlan.jobs.form, planetPlan.jobs.deep, planetPlan.jobs.patch, planetPlan.jobs.relief];
  const keys = plans.map(plan => plan.alone?.({ ...river, ...tile }));
  for (const plan of plans) expect(plan.openingMs?.({ ...river, ...tile })).toBeGreaterThan(plan.estimateMs / 2);
  expect(keys[0]).toBeTruthy();
  expect(new Set(keys).size).toBe(1);
});

it('keeps two neighbourhoods per worker within a third of even the mobile allowance', async () => {
  const { BLOCK, KEPT, heldPlaces } = await import('../../../../../../../src/makers/land/terrain/patterns/place');
  const { SNAG_CELLS } = await import('../../../../../../../src/makers/land/terrain/patterns/lands/springs');
  const { LENGTH_SAMPLES } = await import('../../../../../../../src/makers/land/terrain/patterns/light');
  // source: springs.ts stores six doubles per snag, light.ts stores two water tables of three bands.
  const numbers = BLOCK ** 2 * KEPT + 6 * SNAG_CELLS + 2 * 3 * LENGTH_SAMPLES;
  const bytes = heldPlaces().limit * numbers * Float64Array.BYTES_PER_ELEMENT;
  expect(8 * bytes).toBeLessThan(memoryBytes(true) / 3);
  expect(groundJobs.held.run().sites).toBeDefined();
});

it('uses the same path and bed for mesh heights without asking for a tree shadow at every height sample', async () => {
  const { livingPlace } = await import('../../../../../../../src/makers/life/flora/sites/all');
  const { fullAt } = await import('../../../../../../../src/makers/land/local-ground/makers');
  const { GROUND } = await import('../../../../../../../src/makers/land/local-ground/core');
  const { vi } = await import('vitest');
  const points = [0, 0, 1, 1, 2, 2];
  for (const id of ['l-tundra', 'l-river'] as const) {
    const place = livingPlace(id);
    const paint = vi.spyOn(place, 'ground');
    const heights = fullAt(id, points, .25, true);
    expect(paint).not.toHaveBeenCalled();
    paint.mockRestore();
    const full = fullAt(id, points, .25);
    for (let k = 0; k < full.length; k += GROUND) expect(heights[k]).toBe(full[k]);
  }
});

it('returns the dated fine heights in interruptible rows after the mesh', async () => {
  const { BOUNDS_WORDS } = await import('../../../../../../../src/engine/render/ground/relief');
  const { STORE } = await import('../../../../../../../src/core/math/geometry/cube');
  const run = groundJobs.deep.steps({ ...europa, ...tile, side: SIDE, relief: true });
  let rows = 0, result = run.next();
  while (!result.done) { rows++; result = run.next(); }
  expect(rows).toBeGreaterThanOrEqual(STORE + SIDE);
  const { page } = result.value;
  if (!('heightM' in page)) return expect.fail('Keep the same mesh with the finer heights');
  const ground = recordedSite(siteOf(europa.land.made)!.site, PAINT_UM);
  for (let y = 0; y <= CELLS; y += 7) for (let x = 0; x <= CELLS; x += 5) {
    const up = direction(tile.face, nodeAt(tile.level, CELLS * tile.i + x), nodeAt(tile.level, CELLS * tile.j + y));
    const [a, b] = ground.flat(up);
    const height = ground.height(a, b, texelM(europa.radiusM, tile.level));
    expect(page.relief![BOUNDS_WORDS + (y + 1) * STORE + x + 1]).toBe(Math.fround(height - (page.lowM + page.highM) / 2));
  }
});

it('keeps distant spring cells distinct and releases old neighbourhoods', async () => {
  const { snags } = await import('../../../../../../../src/makers/land/terrain/patterns/lands/springs');
  let visits = 0;
  const hit = snags(() => { visits++; return 1; }, 1, 1);
  const first = hit(0, 0, 0, 1);
  hit(1, -65536, 0, 1);
  expect(visits).toBe(18);
  for (let i = 1; i <= 500; i++) hit(3 * i, 0, 0, 1);
  const before = visits;
  expect(hit(0, 0, 0, 1)).toBe(first);
  expect(visits - before).toBe(9);
});

it('keeps the ridge heights while skipping unreachable ridges and pigment samples', async () => {
  const { COST } = await import('../../../../../../../src/makers/land/terrain/patterns/lib');
  const ground = recordedSite(siteOf(europa.land.made)!.site, PAINT_UM);
  const before = COST.noise;
  const heights = Array.from({ length: 400 }, (_, i) =>
    ground.height(3000 * (i % 20 - 10), 3000 * (Math.floor(i / 20) - 10), 2 ** (i % 12 - 3)));
  // source: Node, the same 400 site samples before culling, 882285 noise reads.
  expect(heights.reduce((sum, h, i) => sum + h * (i + 1), 0)).toBeCloseTo(3859911.440202498, 6);
  expect(COST.noise - before).toBeLessThan(882285 / 2);
});

it('reads the same spring water share with and without pigment and slope', () => {
  const ground = recordedSite('kind-spring-air', PAINT_UM);
  const out = { sent: new Float64Array(3), rough: 0, soil: false, water: 0 };
  const shares = new Set<number>();
  for (let y = -40; y < 140; y++) {
    const z = ground.height(0, y, .5);
    ground.paint(0, y, z, 0, .5, out);
    shares.add(out.water);
    expect(ground.waterShare!(0, y, .5)).toBe(out.water);
  }
  expect(shares).toContain(0);
  expect(shares).toContain(1);
});

it('reports outstanding visible relief and sends the largest cells first while the mesh is already whole', async () => {
  const { FlatGround } = await import('../../../../../../../src/session/things/ground');
  const { FlatScene } = await import('../../../../../../../src/engine/render/debug-picture/scene');
  const { land, radiusM } = surface('kind-slot-canyon');
  const spans: number[] = [];
  const ground = new FlatGround(land, radiusM, () => {}, {
    stop() {},
    ask(job, done, _, reason, pixels) {
      if (job.relief) {
        expect(['screen', 'sheet'], 'a page some levels up mends many pixels at once and does not wait behind bare corners').toContain(reason);
        spans.push(pixels!());
      } else done(groundJobs.patch.run({ ...job, side: SIDE }).page, 0);
    },
  });
  const out = new FlatScene();
  for (let frame = 0; frame < 10 && !spans.length; frame++) {
    out.clear();
    ground.draw(out, 0, { eye: [radiusM / 500, 0, 0], axes: [[0, 1, 0], [0, 0, 1], [1, 0, 0]], widthPx: 120, heightPx: 90, focalPx: 100 });
    ground.end();
  }
  expect(ground.whole).toBe(true);
  expect(spans.length).toBeGreaterThan(1);
  expect(ground.late).toBeGreaterThanOrEqual(spans.length);
  expect(spans).toEqual([...spans].sort((a, b) => b - a));
  ground.close();
});

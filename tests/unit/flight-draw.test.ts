import { createHash } from 'node:crypto';
import { scheduler } from 'node:timers/promises';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { faceOf } from '../../src/core/cube';
import { flightFrames } from '../../src/app/flight-frames';
import { FlatHost, FlatScene } from '../../src/engine/flat';
import { flightFrame } from '../../src/session/flight-frame';
import { SCREEN } from '../../src/engine/flat-scene';
import { samplePatch } from '../../src/kinds/planet/land/patch';
import { world } from '../../src/kinds/planet/land/relief';
import { heatColour } from '../../src/engine/level-system';
import { loadWeb, type Preparation } from '../../src/session/flight-load';
import { destination, universeFlight } from '../../src/session/universe-flight';
import { GLYPHS } from '../../src/ui/dots';
import { webCentreMpc } from '../../src/session/flight-web';
import { EMERGE_SHAPE_BIT, WebTree, type WebCell } from '../../src/engine/web-tree';
import { mpcOf, openCatalogue, placeOf } from '../../src/universe/catalogue';
import { simulated } from './bare-device';
import { paintFlight } from './flight-painter';
import { localWorkers } from './flight-workers';

vi.mock('../../src/kinds/index', async importOriginal => {
  const { KINDS } = await importOriginal<typeof import('../../src/kinds/index')>();
  return { KINDS: KINDS.map(k => !k.place ? k : { ...k, place: { ...k.place,
    layers: k.place.layers.map(l => ({ ...l, reachM: l.cellM <= 10 ? Math.min(l.reachM, l.cellM) : 0 })),
  } }) };
});

afterAll(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function inside(scene: FlatScene, width: number, height: number) {
  const panels = scene.patches;
  const first = (panels.count - 3 * 6) * panels.stride;
  for (let i = first; i < panels.count * panels.stride; i += panels.stride) {
    expect(panels.words[i+7]).toBe(SCREEN);
    expect(panels.words[i+3]).toBe(0xff000000);
    expect(panels.floats[i]).toBeGreaterThan(0);
    expect(panels.floats[i+1]).toBeGreaterThan(0);
  }
  const { count, floats, words } = scene.letters;
  expect(count).toBeGreaterThan(0);
  const end = new Map<number, number>();
  for (let i = 0; i < count * 16; i += 16) {
    const x = floats[i+8]!, y = floats[i+9]!, dot = floats[i+10]!, size = words[i+11]!;
    if (words[i+7] !== SCREEN || x < 0 || y < 0 || x+(size&255)*dot > width || y+(size>>8)*dot > height)
      throw Error('Keep the whole label on screen');
    if (x < (end.get(y) ?? 0)) throw Error('Separate the labels');
    end.set(y, x+(size&255)*dot);
  }
}

async function prepare() {
  const sky = openCatalogue(), preparation: Preparation[] = [];
  await scheduler.yield();
  const { route: goal, stars } = await destination(sky, part => {
    preparation.push({ part, worker: 'Bare worker', madeMs: 1 });
    return scheduler.yield();
  });
  const { device, canvas, write } = simulated();
  const host = await FlatHost.create(device, canvas);
  const webTree = new WebTree(placeOf(webCentreMpc).cell);
  let clock = 0;
  await scheduler.yield();
  const loads = loadWeb(sky, 'Bare worker', () => ++clock, (cell, rows) => { webTree.addTile(cell, rows); }, 32);
  await scheduler.yield();
  const before = loads.at(-1)!.total;
  const groupMpc = mpcOf(goal.web.group.galaxy.place);
  const group = loadWeb(sky, 'Bare worker', () => ++clock, (cell, rows) => { webTree.addTile(cell, rows); }, 12, groupMpc);
  for (const cell of group) loads.push({ ...cell, total: before + cell.total });
  const width = 640, height = 360, fps = 30;
  const film = flightFrames(sky, goal, stars, width, height, fps, loads, preparation, webTree), web = film.webSpace;
  const path = universeFlight(goal, fps);
  const sample = path.legs.flatMap(leg => leg.views.map((view, i) => ({
    frame: Math.floor(leg.first + (leg.last-leg.first)*(i+.5)/leg.views.length), stage: leg.stage, view,
  })));
  sample.unshift({ frame: 0, stage: 'load', view: 'seed' });
  sample.push({ ...sample.at(-1)!, frame: film.last });
  return { goal, film, web, webTree, host, write, sample, width, height };
}

async function landingFrames({ film, web, sample }: Awaited<ReturnType<typeof prepare>>) {
  const { FlightScene } = await import('../../src/app/flight-scene');
  const { KINDS } = await import('../../src/kinds');
  const crew = localWorkers(KINDS);
  const scene = new FlightScene(film, web, GLYPHS);
  const { frame } = sample.find(s => s.view === 'where things stand')!;
  const moving = scene.move(frame);
  await crew.placingStarted;
  return { FlightScene, settled: await moving, cells: crew.cells };
}

/** The web's marks of a picture as the chip has them, each at its own place. */
function webWords(tree: WebTree, chosen: readonly WebCell[]) {
  return chosen.map(cell => {
    const words = tree.marksFor(cell, 0).words.slice();
    for (let i = 0; i < words.length; i += 12) if (words[i + 10]! & EMERGE_SHAPE_BIT) { words.fill(0, i + 4, i + 7); words[i + 11] = 0; words[i + 10]! &= ~EMERGE_SHAPE_BIT; }
    return words;
  });
}

let fixture: Awaited<ReturnType<typeof prepare>>;
let landing: Awaited<ReturnType<typeof landingFrames>>;
beforeAll(async () => { fixture = await prepare(); }, 600000);
beforeAll(async () => { landing = await landingFrames(fixture); }, 600000);
afterAll(() => fixture?.host.destroy());

it('samples the same elevation, materials and climate as the two landing sites', () => {
  const { goal } = fixture;
  for (const { site, planet } of goal.systems) {
    if (!site) continue;
    const { land, level, climate, soil } = site;
    const { face, u, v } = faceOf(site.up);
    const radiusM = planet.radius, i = (1+u)*2**(level-1), j = (1+v)*2**(level-1);
    const patch = samplePatch(world(land, radiusM), { face, level, i, j, radiusM, land }, 4);
    expect(patch.heightM[0]).toBeCloseTo(site.heightM, 6);
    expect(patch.shares.slice(0, site.names.length)).toEqual(Float32Array.from(soil.share));
    if (climate) {
      expect(patch.warmthK![0]).toBe(Math.fround(climate.T));
      expect(patch.rainMYear![0]).toBe(Math.fround(climate.R));
    }
  }
});

it('waits for the ground and for every cell of what stands on it', () => {
  const { settled, cells } = landing;
  expect(cells).toBeGreaterThan(0);
  expect(settled.row.late).toBe(0);
  expect(settled.row.patches).toBeGreaterThan(0);
  expect(settled.row.things).toBeGreaterThan(0);
});

it('finds on the page every eye of the route that the worker sends', () => {
  const { film, goal, sample, width, height } = fixture;
  const sent = structuredClone(goal), path = universeFlight(sent, 30), times: number[] = [];
  for (const { frame } of sample) {
    const { camera, frames } = film.frame(frame);
    const start = performance.now(), here = flightFrame(sent, path.step(frame), width, height);
    times.push(performance.now() - start);
    expect(here.camera).toEqual(camera);
    expect(here.frames.known.map(f => [f.id, f.offset, f.cell, f.rotation])).toEqual(frames.known.map(f => [f.id, f.offset, f.cell, f.rotation]));
  }
  times.sort((a, b) => a - b);
  console.log('An eye of the route on the page, middle and longest ms', times[times.length >> 1], times.at(-1));
});

it('goes on along the route with an answer that waits for nothing, and has the galaxies in the web about it', async () => {
  const { FlightScene } = landing, { film, web, sample } = fixture, scene = new FlightScene(film, web, GLYPHS, true);
  for (const stage of ['galaxy A', 'galaxy B']) {
    const { frame } = sample.find(s => s.stage === stage && s.view === 'stars')!;
    let { row } = await scene.move(frame);
    expect(row.galaxies).toBeGreaterThan(0);
    for (let i = 0; i < 200 && !row.stars; i++) { await scheduler.wait(1); ({ row } = await scene.move(frame)); }
    expect(row.stars).toBeGreaterThan(0);
    expect(row.galaxies).toBeGreaterThan(0);
  }
  expect((await scene.move(sample.find(s => s.view === 'ground levels')!.frame)).row.late).toBeGreaterThan(0);
}, 120000);

it('submits every stage and view in order with repeatable scene bytes and complete labels', async () => {
  const { FlightScene } = landing;
  const { film, web, webTree, host, write, sample, width, height } = fixture;
  const run = async (inspect: boolean) => {
    const scene = new FlightScene(film, web, GLYPHS), page = new FlatScene();
    const bytes: string[] = [];
    let things = 0;
    for (const { frame, stage, view } of sample) {
      const { camera, frames, row, web: webUpdate, chosenWeb } = await scene.move(frame), chunks = webWords(webTree, chosenWeb);
      expect(row).toMatchObject({ frame, stage, view, late: 0 });
      if (row.stars) expect(row.cells).toBeGreaterThan(0);
      const transfer: ArrayBuffer[] = [];
      const update = structuredClone({ spaces: scene.out.spaces, edits: scene.out.take(transfer) }, { transfer });
      page.apply(update);
      host.catalogue.update(webUpdate!, page.marks.stride);
      expect(host.draw(page, camera, frames, true)).toBe(true);
      write.mockClear();
      inside(page, width, height);
      if (view === 'orbits' || view === 'zones') {
        const sun = film.frame(frame).bodies!.spheres.find(s => s.albedo === undefined)!;
        const colour = heatColour(sun.temperatureK);
        const hasColour = (r: FlatScene['marks']) => r.words.subarray(0, r.count * r.stride)
          .some((value, i) => i % r.stride === 3 && value === colour);
        expect(hasColour(page.letters)).toBe(true);
        expect(hasColour(page.marks) || hasColour(page.patches)).toBe(true);
      }
      let geometry = host.stats.marks + host.stats.lines;
      for (let i = 0; i < page.patches.count; i += 3) if (page.patches.words[8*i+7] !== SCREEN) geometry++;
      expect(geometry, stage+'/'+view).toBeGreaterThan(0);
      if (view === 'star cells' || view === 'orbits') expect(host.stats.lines).toBeGreaterThan(0);
      if (view === 'ground levels' || stage === 'ground') expect(row.patches).toBeGreaterThan(0);
      things += row.things;
      expect(Object.values(row.byKind).reduce((sum, k) => sum + k.count, 0)).toBe(row.things);
      if (inspect) {
        const show = !!process.env.FLIGHT_PICTURES;
        const { pixels, pins } = paintFlight(show ? 'flight-'+frame+'.png' : undefined, page, host.view, chunks, row.galaxies);
        if (show) console.log(frame, stage, view, row.galaxies, row.stars, row.cells, row.patches, row.things, pixels);
        if (row.things) expect.soft(pins, 'Show the placements at frame '+frame).toBeGreaterThan(0);
        expect.soft(pixels, frame+' '+stage+'/'+view).toBeGreaterThan(0);
      }
      const hash = createHash('sha256');
      let left = row.galaxies;
      for (const chunk of chunks) {
        if (!left) break;
        const n = Math.min(left, chunk.length / page.marks.stride);
        hash.update(chunk.subarray(0, n * page.marks.stride));
        left -= n;
      }
      for (const r of [...page.groups, host.view.rows]) hash.update(r.words.subarray(0, r.count*r.stride));
      bytes.push(hash.digest('hex'));
      await scheduler.yield();
    }
    expect(things).toBeGreaterThan(0);
    return bytes;
  };
  const first = await run(true);
  expect(await run(false)).toEqual(first);
}, 600000);

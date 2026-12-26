import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { Jobs, madeBytes, type Crew } from '../../src/engine/jobs';
import { Memory, memoryBytes } from '../../src/engine/memory';
import { slices } from '../../src/engine/slices';
import { planetJobs } from '../../src/kinds/planet/living/worker';
import { giantJobs } from '../../src/kinds/planet/giants/worker';
import { giantPlan } from '../../src/kinds/planet/giants/work';
import { mapHere, STEEP } from '../../src/kinds/planet/giants/look';
import { livingScene } from '../../src/kinds/planet/living/scenes';
import { CLOUD_PAGES, type CloudJob } from '../../src/kinds/planet/living/weather';
import { hold, takeMap, type MapNote } from '../../src/kinds/planet/living/relief';
import { askLife, climateOf, groundPage, seaOf, tellMap } from '../../src/kinds/planet/requests';
import { keyOf } from '../../src/kinds/planet/living/relief';
import { pastIce, sumsOf } from '../../src/kinds/ring/bands';
import { ACROSS } from '../../src/kinds/ring/ring';
import { DAY, SUN_M } from '../../src/universe/systems/record';
import { starLight, lightTable, surfacesOf, type SurfaceLight } from '../../src/kinds/star/star-light';
import { sunLaws } from '../../src/kinds/star/sun-rows';
import { tree } from '../../src/kinds/tree';
import { prepare } from '../../src/session/warm';
import { generateProceduralSplats, PRESETS } from '../../src/makers/galaxy/procedural';
import { EditCache } from '../../src/makers/galaxy/scene/edit-cache';
import sun from '../../tests/unit/data-star-light.json';

const bands = { channels: sun.um.map(u => [[u, 1]]) as never, z: 0 };
const columns: CloudJob = { at: Array(CLOUD_PAGES).fill([1, 0, 0]), side: 256, finest: 1, cells: [{ page: CLOUD_PAGES - 1, step: 0 }] };
const now = () => performance.now();

function bench() {
  const run = slices([planetJobs, giantJobs, starLight, tree]);
  const rows: string[] = [];
  let count = 0;
  const maps = new Set<string>();
  const crew: Crew = {
    size: 1, stop() {},
    know: (_, key, note) => {
      if (maps.has(key)) return;
      maps.add(key);
      takeMap(structuredClone(note) as MapNote);
    },
    async run(source, job, input, _, __, move = []) {
      const id = ++count, start = now();
      const data = structuredClone(input, { transfer: move });
      let result = await run({ id, source, job, data, slices: true });
      while (result && 'paused' in result.reply) result = await run({ id, step: 'resume' });
      if (!result || !('made' in result.reply)) throw Error(JSON.stringify(result));
      const made = structuredClone(result.reply.made, { transfer: result.move });
      rows.push(`${job} ${(now() - start).toFixed(1)}ms ${madeBytes(made)}B`);
      return made;
    },
  };
  return { rows, jobs: new Jobs(crew, undefined, undefined, new Memory(memoryBytes(false), 60000, now)) };
}

export async function arrival(name: string, warm: boolean) {
  const { rows, jobs } = bench();
  const signal = new AbortController().signal;
  // source: engine/renderer.ts catalogue history, tests/unit/galaxy-scene.test.ts
  const history = new EditCache<ReturnType<typeof generateProceduralSplats>>(20 << 20);
  const params = { ...PRESETS.spiral, nStellar: 600, nDustEmit: 120 };
  const catalogue = () => {
    const key = JSON.stringify(params), had = history.get(key);
    if (had) return had;
    const start = now(), made = generateProceduralSplats(params);
    history.put(key, made, made.splats.byteLength + made.residuals.byteLength);
    rows.push(`spiral ${(now() - start).toFixed(1)}ms ${made.splats.byteLength}B`);
    return made;
  };
  // source: tests/unit/body-land.test.ts, living/scenes.ts and tests/unit/data-star-light.json
  const s = livingScene('wet', name === 'sea' ? { seed: 12 } : {}).spheres[1]!;
  const surface = name === 'airless' ? { ...s, planet: undefined, radiusM: 3.3895e6, land: { seed: 4, gravity: 3.71, oldestGyr: 3.85 } }
    : { ...s, land: { ...s.land!, grown: name === 'living' } };
  const giant = livingScene('giant').spheres[1]!;
  const star = { ...livingScene('wet').spheres[0]!, radiusM: sun.radius * SUN_M, temperatureK: sun.teff,
    star: { seed: sun.seed, gravity: 10 ** sun.logg / 100, day: sun.period * DAY, axes: [1,0,0,0,1,0,0,0,1] as const } };
  // source: living/relief.ts keeps two globes
  hold('empty-a', {} as never); hold('empty-b', {} as never);
  const before = now();
  if (warm) {
    if (name === 'galaxy') catalogue();
    else await prepare(jobs, { sphere: name === 'giant' ? giant : name === 'star' ? star : surface, columns }, 'going', signal);
  }
  const start = now(), ahead = rows.length;
  if (warm && name === 'giant') expect(rows.filter(r => r.startsWith('map '))).toHaveLength(1);
  if (name === 'galaxy') {
    expect(catalogue().splats.byteLength).toBeGreaterThan(0);
  } else if (name === 'star') {
    const asks = surfacesOf(sunLaws(sun), sun.logg);
    const all = await Promise.all(asks.map(a => jobs.request<SurfaceLight>(starLight, 'surface', a, 'screen')));
    expect(lightTable(all, bands).byteLength).toBeGreaterThan(0);
  } else if (name === 'giant') {
    const { radiusM, ring } = giant;
    if (warm) expect(mapHere('saturn', radiusM)).toBeDefined();
    else {
      const file = Uint8Array.from(readFileSync(new URL('../../src/kinds/planet/giants/maps/saturn.map', import.meta.url))).buffer;
      await jobs.request(giantPlan, 'map', { name: 'saturn', file, radiusKm: radiusM / 1e3, steep: STEEP }, 'screen');
      expect(file.byteLength).toBe(0);
    }
    const sums = sumsOf(bands, sun.teff, pastIce);
    await jobs.request(giantPlan, 'rings', { ring, radiusM, sums, across: [ACROSS[0], ACROSS[1]], mu0s: [.5], lit: 1 }, 'screen');
  } else {
    const { land, radiusM, planet } = surface;
    if (planet) {
      const { globe } = await climateOf(jobs, planet, radiusM, 'screen');
      tellMap(jobs, { map: keyOf(planet, radiusM), globe });
      await askLife(jobs, { planet, radiusM, sea: seaOf(planet) }, 'screen');
      await askLife(jobs, { planet, radiusM, pages: columns }, 'screen');
    }
    for (let face = 0; face < 6; face++) {
      const { page } = await groundPage(jobs, { land, radiusM, face, level: 0, i: 0, j: 0 }, 'screen');
      expect(page.height.byteLength).toBeGreaterThan(0);
    }
    if (name === 'living') for (const job of ['wood1', 'crown1']) await jobs.request(tree, job, { species: 'oak', stand: 0, g: 10 }, 'screen');
  }
  const elapsedMs = now() - start;
  if (warm) expect(rows.slice(ahead).map(row => row.split(' ')[0])).toEqual(name === 'living' ? ['wood1', 'crown1'] : name === 'giant' ? ['rings'] : []);
  console.log(`${name} ${warm ? 'warm' : 'cold'}: before go ${(start - before).toFixed(1)}ms, after go ${elapsedMs.toFixed(2)}ms, ${rows.slice(ahead).join(' → ') || 'all reused'}`);
  jobs.stop();
  return elapsedMs;
}

import { arrival } from './arrival-work';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { livingScene } from '../../src/kinds/planet/living/example';
import { globe } from '../../src/kinds/planet/living/globe';
import { hold, keyOf } from '../../src/kinds/planet/living/relief';
import { CLOUD_PAGES, cloudPages, weatherMap } from '../../src/kinds/planet/living/weather';
import { makePage } from '../../src/kinds/planet/land/page';
import { world } from '../../src/kinds/planet/land/relief';
import { madeHere } from '../../src/makers/sea/plan';
import { arraysOf as buffersOf } from '../../src/engine/buffers';
import { layMap, layRings } from '../../src/kinds/planet/giants/work';
import { STEEP } from '../../src/kinds/planet/giants/look';
import { pastIce, sumsOf } from '../../src/kinds/ring/bands';
import { ACROSS } from '../../src/kinds/ring/ring';
import { tree } from '../../src/kinds/tree';
import { lightTable, starLight, surfacesOf } from '../../src/kinds/star/star-light';
import { sunLaws } from '../../src/makers/field/sun-rows';
import { generateProceduralSplats, PRESETS } from '../../src/makers/galaxy/procedural';
import sun from '../../tests/unit/data-star-light.json';

const bands = { channels: sun.um.map(u => [[u, 1]]) as never, z: 0 };
const names = ['airless', 'sea', 'living', 'giant', 'star', 'galaxy'] as const;
type Name = typeof names[number];
const now = () => performance.now();
// source: first direct run of this file before changing any maker or queue, in ms
const beforeMs = { airless: 321.1, sea: 1535.7, living: 1743.8, giant: 1440.9, star: 7506.8, galaxy: 4158.7 };
console.log('| arrival | before ms | cold ms | warm ms | direct now ms | direct makers in order |');

async function measure(name: Name) {
  const rows: string[] = [];
  const start = now();
  const step = <T>(maker: string, make: () => T) => {
    const before = now(), made = make();
    const ms = now() - before;
    if (maker.startsWith('page:')) expect(ms, `Move ${maker} to the crew or cut it into slices`).toBeLessThanOrEqual(4);
    rows.push(`${maker} ${ms.toFixed(1)} ms / ${buffersOf(made).reduce((s,b) => s + b.byteLength, 0)} B`);
    return made;
  };
  if (name === 'galaxy') {
    // source: tests/unit/galaxy-scene.test.ts, reduced spiral
    const splats = step('catalogue: spiral', () => generateProceduralSplats({ ...PRESETS.spiral, nStellar: 600, nDustEmit: 120 }).splats);
    expect(splats.byteLength).toBeGreaterThan(0);
  } else if (name === 'star') {
    const asks = step('page: asks', () => surfacesOf(sunLaws(sun), sun.logg));
    const all = step('crew: surfaces', () => asks.map(a => starLight.jobs.surface.run(a)));
    expect(step('page: table', () => lightTable(all, bands)).length).toBeGreaterThan(0);
  } else if (name === 'giant') {
    const { ring, radiusM } = livingScene('giant').spheres[1]!;
    const file = Uint8Array.from(readFileSync(new URL('../../src/kinds/planet/giants/maps/saturn.map', import.meta.url))).buffer;
    const t = now(), map = await layMap({ file, radiusKm: radiusM / 1e3, steep: STEEP });
    rows.push(`giants: weather ${(now() - t).toFixed(1)} ms / ${buffersOf(map).reduce((s,b) => s + b.byteLength, 0)} B, input ${file.byteLength} B`);
    const sums = step('page: bands', () => sumsOf(bands, sun.teff, pastIce));
    const rings = step('giants: rings', () => layRings({ ring: ring!, radiusM, sums, across: [ACROSS[0], ACROSS[1]], mu0s: [.5], lit: 1 }));
    expect(rings.sheets.length).toBeGreaterThan(0);
  } else {
    // source: tests/unit/body-land.test.ts and living/scenes.ts
    const s = livingScene('wet', name === 'sea' ? { seed: 12 } : {}).spheres[1]!;
    const radiusM = name === 'airless' ? 3.3895e6 : s.radiusM;
    const land = name === 'airless' ? { seed: 4, gravity: 3.71, oldestGyr: 3.85 } : { ...s.land!, grown: name === 'living' };
    if (name !== 'airless') {
      const planet = s.planet!;
      const g = step('living: globe', () => globe(planet, radiusM));
      step('living: weather', () => weatherMap(planet, g));
      hold(keyOf(planet, radiusM), g);
      // source: living/waves.ts, living/clouds.ts cheap, first outer column page at hour zero
      step('living: sea', () => madeHere({ gravity: planet.gravity, wind: 9, fetchM: 5e5, hours: 48, depthM: 1e9, seed: planet.seed }));
      step('living: cloud', () => cloudPages(planet, g, radiusM, { at: Array(CLOUD_PAGES).fill([1, 0, 0]), side: 256, finest: 1, cells: [{ page: CLOUD_PAGES - 1, step: 0 }] }));
    }
    const ground = step('land: world', () => world(land, radiusM));
    const faces = step('land: six faces', () => Array.from({length: 6}, (_, f) => makePage(ground, f, 0, 0, 0)));
    expect(faces[0]!.height.byteLength).toBeGreaterThan(0);
    if (name === 'living') {
      // source: tests/unit/kinds/sky-share.test.ts
      const oak = { species: 'oak', stand: 0, g: 10 };
      for (const job of ['wood1', 'crown1']) step('crew: ' + job, () => tree.jobs![job]!.run(oak));
    }
  }
  const direct = now() - start;
  const cold = await arrival(name, false);
  const warm = await arrival(name, true);
  console.log(`| ${name} | ${beforeMs[name]} | ${cold.toFixed(1)} | ${warm.toFixed(2)} | ${direct.toFixed(1)} | ${rows.join(' → ')} |`);
}

it.each(names)('arrival CPU work for %s', measure, 120000);

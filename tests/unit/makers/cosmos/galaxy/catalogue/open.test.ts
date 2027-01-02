import { Word, metaArchetype, SourceShape, STELLAR_POINT_FLOATS as stride } from '../../../../../../src/makers/cosmos/galaxy/types';
import { createHash } from 'node:crypto';
import { serialize } from 'node:v8';
import { afterEach, expect, it, vi } from 'vitest';
import { valueOf } from '../../../../names/value';
import { universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { firstStars, madeGalaxy } from '../../../../../../src/engine/render/web/galaxy-work';
import * as maps from '../../../../../../src/engine/render/volume/light/galaxy-midplanes';
import * as structure from '../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import * as diffuse from '../../../../../../src/makers/cosmos/galaxy/subsystems/stars/diffuse-stellar';
import * as clusters from '../../../../../../src/makers/cosmos/galaxy/subsystems/stars/star-clusters';
import * as regions from '../../../../../../src/makers/cosmos/galaxy/scene/regions/hii-clusters';
import * as glowing from '../../../../../../src/makers/cosmos/galaxy/subsystems/hii-nebulae';
import { galaxyIn } from '../../../../../../src/session/galaxy/frame';
import { openCatalogue, keyOf } from '../../../../../../src/universe/catalogue';
import type { Address } from '../../../../../../src/universe/interface';
import scenes from '../../../../../../src/universe/scenes.json';

afterEach(() => { vi.restoreAllMocks(); });
const sky = openCatalogue({ seed: 1 });
const digest = (data: ArrayBufferView) => createHash('sha256').update(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)).digest('hex').slice(0,16);

// source: Seed 1 at clock zero with the live equilibrium gas and molecular birth records, measured by this test
// source: the exact arithmetic of e62d8564f moved its gas and young clusters by 3 in 10^9 at most
// source: 973e2f882 gives each galaxy of a merger its share of the star formation, so the two have half as many young clusters.
const baseline = {
  group: ['5a46691a7b32626f','81b01704a1cd9890','8128ba2d60e0077a','59fb62ba1bd6370a','5386997cac319761','040d6f4912706a2c'],
  // source: 1e92702e0 gave bars their lens and took the young stars from beside them, 468e28325 weighs the swept gas on the disc's own rings
  'compact-group': ['1374df6f4f6c470e','b66f229898d1ead6','557df2aa80808b99','fa8083b6b960e7d1','85ebe8d835e21579','213e5615cdf011c2'],
  cluster: ['35e542467029b4dd','b8727a27a16abedc','c378d036dcc6c8d5','96f7e31d403a7662','505d43df8946169a','58a425ef91a92433'],
  merger: ['74c41355e7343f35','921556fd3d6c3cfa','af3ae9cf001563a0','c14b18039d313183','97b881dc22d85dae','f4470b3288250e9f','3abe03484f24dec2'],
};

for (const [name, expected] of Object.entries(baseline)) it(name, () => {
  const { record, params } = valueOf(galaxyIn(sky, universeFrame(), scenes.find(s => s.name === name)!.at as Address));
  const { galaxy: g, address } = record;
  const times: Record<string, number[]> = {}, calls: Record<string, number> = {};
  function timed<A extends unknown[], T>(label: string, fn: (...args:A)=>T) {
    return (...args:A) => {
      const start = performance.now();
      const value = fn(...args);
      (times[label] ??= []).push(Math.round(performance.now()-start));
      calls[label] = (calls[label] ?? 0) + 1;
      return value;
    };
  }
  const first = timed('first',firstStars)(params);
  const structureTime = timed('structure',structure.buildGalaxyStructureContext);
  vi.spyOn(structure,'buildGalaxyStructureContext').mockImplementation(structureTime);
  const diffuseTime = timed('diffuse',diffuse.settleDisc);
  vi.spyOn(diffuse,'settleDisc').mockImplementation(diffuseTime);
  const clustersTime = timed('clusters',clusters.emitStarClustersSubsystem);
  vi.spyOn(clusters,'emitStarClustersSubsystem').mockImplementation(clustersTime);
  const regionsTime = timed('regions',regions.hiiClusters);
  vi.spyOn(regions,'hiiClusters').mockImplementation(regionsTime);
  const gasTime = timed('gas',glowing.emitHiiNebulaeSubsystem);
  vi.spyOn(glowing,'emitHiiNebulaeSubsystem').mockImplementation(gasTime);
  const mapsTime = timed('maps',maps.gasDiscsOf);
  vi.spyOn(maps,'gasDiscsOf').mockImplementation(mapsTime);
  const made = timed('made',madeGalaxy)(params);

  const {data, stars, order, discs} = made;
  const masses = [g.stars, g.hi, g.h2, g.dust];
  const sample = (data.galaxies?.map(part => part.ctx) ?? [data.structureCtx]).flatMap(({ gas, hii }) => {
    if (!gas) return [];
    const rows = [0, .25, .5, 1, 2].flatMap(x => [0, .1].flatMap(z =>
      [gas.rho('HI', x, x / 2, z), gas.rho('H2', x, x / 2, z), gas.dustRho(x, x / 2, z)]));
    return rows.concat(hii?.clusters.flatMap(c => [...c.centre, c.massMsun, c.ageMyr, c.q]) ?? []);
  });
  const measurements = [digest(first.places), digest(stars), digest(order), ...discs.map(d => digest(d.middle)),
    digest(Float64Array.from(sample)), digest(Float64Array.from([...masses, ...Object.values(g.light)]))];
  console.log(JSON.stringify({ name, address: keyOf(address), times, n: (data.foreground?.length ?? 0) / stride, bytes: serialize(made).length,
    measurements, masses, bands: g.light }));
  const foreground = data.foreground;
  if (foreground) {
    expect(foreground.buffer.byteLength).toBe(foreground.byteLength);
    const words = new Uint32Array(foreground.buffer, foreground.byteOffset, foreground.length);
    for (let at = Word.meta; at < words.length; at += stride) expect(metaArchetype(words[at]!)).toBe(SourceShape.POINT_STAR);
  }
  expect(calls.diffuse ?? 0).toBeLessThanOrEqual(discs.length);
  expect(measurements).toEqual(expected);
  expect(stars.byteLength).toBeGreaterThan(0);
}, 120000);

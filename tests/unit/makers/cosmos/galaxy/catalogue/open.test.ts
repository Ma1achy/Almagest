import { Word, metaArchetype, SplatArchetype, RADIATIVE_SPLAT_3D_FLOATS as stride } from '../../../../../../src/makers/cosmos/galaxy/types';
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

// source: Seed 1 at clock zero with the live equilibrium gas and molecular birth records, measured by this test.
const baseline = {
  group: ['3aae24d0c8295ef1','9bcaf1ccc5b2bad9','4709740aedf20c77','79bb4bfea2b65858','21e3548b989ca847','040d6f4912706a2c'],
  'compact-group': ['d191e5e20227ecdb','aaf387cee39f386f','696ecb5dab995d1f','42ffa69890f6f131','5d36a1589f87c641','213e5615cdf011c2'],
  cluster: ['35e542467029b4dd','7c2f9710fd73bf19','e6175654d488f7f2','1b5d534d5bc04b20','c385e82fff49f1f7','58a425ef91a92433'],
  merger: ['7ec15ced4ee2c20c','194fca6a07fa6ca9','af3ae9cf001563a0','7b3aa4268c2dbba9','e06868e05bd1adfa','b4da1d372463a5c8','3abe03484f24dec2'],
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
  console.log(JSON.stringify({ name, address: keyOf(address), times, n: data.count, bytes: serialize(made).length,
    measurements, masses, bands: g.light }));
  expect(data.splats.buffer.byteLength).toBeLessThanOrEqual(Math.max(1, data.count) * stride * Float32Array.BYTES_PER_ELEMENT);
  const words = new Uint32Array(data.splats.buffer, data.splats.byteOffset, data.splats.length);
  for (let at = Word.meta; at < words.length; at += stride) expect(metaArchetype(words[at]!)).toBe(SplatArchetype.POINT_STAR);
  expect(calls.diffuse ?? 0).toBeLessThanOrEqual(discs.length);
  expect(measurements).toEqual(expected);
  expect(stars.byteLength).toBeGreaterThan(0);
}, 120000);

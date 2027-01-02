import { expect, it } from 'vitest';
import { byName } from '../../../../../src/core/random/chain';
import { towerShare, weatherSurfaceM } from '../../../../../src/makers/shared/particles/cover';
import { scale } from '../../../../../src/core/math/vec';
import { childFrame, PC_PER_KM, positionAt, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { VtTree } from '../../../../../src/engine/render/volume/tree';
import { VtResidency } from '../../../../../src/engine/render/volume/tree/residency';
import { VtSlots } from '../../../../../src/engine/render/volume/tree/slots';
import type { WorldAsk } from '../../../../../src/engine/render/level/open-world';
import type { GroundBody } from '../../../../../src/engine/render/level/system';
import type { Eye } from '../../../../../src/engine/render/level/world';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import plug from '../../../../../src/kinds/land/weather/plug';
import { FieldSource, fieldSite } from '../../../../../src/search/field/site';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { placeParts } from '../../../../../src/universe/address/place-key';
import { catalogueAddress } from '../../../../../src/universe/catalogue/address';
import { NONE } from '../../../../../src/universe/common';
import { gravity } from '../../../../../src/universe/systems/record';
import { seconds, steps, written } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';
import { stormSamples } from './storm-site';

// source: parcels.test.ts; seed 11 C5 froze to 256 K after commits e8508e25b and 5dfbb35b3, whereas this 298 K wet world has convective storms over land
const address = '10/273/448/247/0>11/0/0/0/39>A1';
const universe = { seed: 1, how: NONE };

async function landfall(take: ReturnType<ReturnType<typeof facesFor>>) {
  const seed = byName(universe.seed, 'body', address);
  const moments = Array.from({ length: 8 }, (_, i) => steps((i + 1) * 6 * 3600));
  for await (const { moment, direction, sample: air } of stormSamples(take, address, moments)) {
    const storm = air.sky.storm;
    if (storm.topM <= 10000 || storm.intensity <= 0.25 || air.sky.precipitation.kind !== 'rain' || air.sky.precipitation.groundRateMmH <= 0) continue;
    const waters = valueOf(await atPlace(take, 'waters', { address, moment }));
    const water = valueOf(waters.at({ direction, cellM: 32 }));
    const heightM = weatherSurfaceM(water), surfaceM = air.radiusM + heightM;
    if (heightM <= 0 || water.bodyKind === 'pool' ||
      towerShare({ seed, surfaceM: scale(direction, surfaceM), cellM: 32 }, storm.coreHalfWidthM) <= 0.9) continue;
    return { moment, direction, air, water, surfaceM, seed };
  }
}

it('opens the live cloud tree and particle frames during a generated storm over land', async () => {
  const take = facesFor(plugs, universe)(plug);
  const found = await landfall(take);
  expect(found, 'a tall raining tower over land').toBeDefined();
  const { moment, direction, air, water, surfaceM, seed } = found!;
  const place = valueOf(placeParts(address));
  const site = new FieldSource(universe.seed).host({ ...place, galaxy: valueOf(catalogueAddress(place.galaxy)), ticks: written(moment) });
  const planet = site.body()!;
  const radiusM = planet.radius;
  const coords = [Math.asin(direction[2]), Math.atan2(direction[1], direction[0])].map(angle => String(angle * 180 / Math.PI));
  expect(towerShare({ seed, surfaceM: scale(direction, surfaceM), cellM: 32 }, air.sky.storm.coreHalfWidthM)).toBeGreaterThan(0.9);
  expect(surfaceM - radiusM).toBeGreaterThan(0);
  expect(surfaceM - radiusM).toBeCloseTo(weatherSurfaceM(water), 6);
  expect(air.sky.storm.topM).toBeGreaterThan(10000);
  const question = { ...universe, take, moment: steps(0), address, bodies: [planet], args: [address, ...coords],
    flags: { distance: '32', height: '50', at: String(seconds(moment)), why: '1' } };
  const [verb] = plug.verbs;
  expect(await verb!.answer({ ...question, flags: { distance: '-1' } })).toMatchObject({ ok: false, error: { kind: 'usage' } });
  expect(await verb!.answer({ ...question, flags: { ...question.flags, strike: '1,2,3' } })).toMatchObject({ ok: false, error: { kind: 'usage' } });
  const reading = valueOf(await verb!.answer(question));
  expect(reading).toMatchObject({
    momentTicks: written(moment), why: expect.any(Array), storm: { topM: expect.any(Number) },
    lightning: { events: { fault: { kind: 'part-not-in-yet' } } },
    particles: { sources: expect.arrayContaining([expect.objectContaining({ design: 'rain' })]) },
  });
  const high = valueOf(await verb!.answer({ ...question, flags: { ...question.flags, height: '5000' } }));
  expect(high).toMatchObject({ why: expect.arrayContaining([expect.stringContaining('Wind changes by')]) });
  expect((high as { cloud: { waterKgM3: number } }).cloud.waterKgM3).toBeGreaterThan(0);
  expect(high).toMatchObject({ why: expect.arrayContaining([expect.stringContaining('medium samples')]),
    light: { firstNmgySr: expect.any(Array), diffuseNmgySr: expect.any(Array) } });
  expect(high).toMatchObject({ light: { opticalDepth: expect.any(Number), samples: expect.any(Number) },
    cloud: { radiusUm: expect.any(Number), extinctionPerKm: expect.any(Number) } });
  expect(JSON.stringify(reading)).toBeDefined();
  const check = await plug.doctor({ ...universe, address, moment }, take);
  expect(check.of).toBe('Clouds and particles');
  const fields = await plug.fields.open();
  for (const field of fields) {
    const read = valueOf(await field.from!({ address, moment }, take));
    const altitudeM = field.id === 'planet.cloudWater' ? 5000 : 50;
    const value = read(fieldSite(site, { dir: [...direction], groundLevel: 14, altitudeM }));
    if (field.id === 'planet.weatherFog') expect(value).toBe(air.sky.fog.depthM);
    else if (field.id === 'planet.poolDepth') expect(value).toBe(0);
    else if (field.id === 'planet.floodOffset') expect(value).toBe(water.level.floodOffsetM);
    else expect(value).toBeGreaterThan(0);
  }
  const system = universeFrame();
  const own = childFrame(system, { id: address, kind: 'body', unitPc: PC_PER_KM / 1000 });
  const body: GroundBody = { address, place, system, own, distanceM: radiusM, ring: false,
    sphere: { id: place.body!, radiusM, land: site.land(), temperatureK: planet.warmth, albedo: 0,
      gravity: gravity(planet) as GroundBody['sphere']['gravity'], position: [0, 0, 0] } };
  const eye = { time: moment, at: positionAt(own, scale(direction, surfaceM + (water.figureRiseM ?? 0) + 50)), focalPx: 800 } as Eye;
  const ask = { request: { debug: { system: 'cloud-volumes/cells' }, time: moment } } as WorldAsk;
  let woke: (() => void) | undefined;
  const nextWake = () => new Promise<void>(resolve => { woke = resolve; });
  const world = await plug.world.open({ ...universe, take, cause: () => 0, wake: () => woke?.() });
  world.begin!(ask.request);
  const levels = world.levels(ask);
  const layer = levels['cloud-volumes']!, cells = levels['cloud-volumes/cells']!;
  const tree = new VtTree();
  const store = { tree, res: new VtResidency(tree, new VtSlots({ dustSlots: 1 }), 10), frames: [] };
  const home = { address: place.galaxy, galaxy: { address: place.galaxy, stars: { tree: store } } };
  expect([...layer.here(home, eye)]).toEqual([]);
  let ready = nextWake();
  expect([...layer.here(body, eye)]).toHaveLength(1);
  expect(world.late).toContain(address);
  while (world.late?.includes(address)) {
    await ready;
    ready = nextWake();
  }
  const opened = [...layer.here(body, eye)][0]!;
  const out = new FlatScene();
  layer.flat(opened, eye, out, 1, 1);
  expect(out.spaces[out.marks.words[7]!]!.frame.parent).toBe(own);
  expect(out.spaces[out.lines.words[7]!]!.frame.parent).toBe(own);
  const roots = [...cells.here(opened, eye)];
  expect(roots.length, world.faults?.join('\n')).toBeGreaterThan(0);
  const distant = { ...eye, at: positionAt(own, [0, 0, radiusM * 100]) };
  expect(cells.size(roots[0]!, distant).errorM).toBe(cells.size(roots[0]!, eye).errorM);
  expect([...tree.nodesOf(0)]).toHaveLength(roots.length);
  for (const root of roots) cells.flat(root, eye, out, 1, 1);
  expect(roots.some(item => world.about!(item.address))).toBe(true);
  const inside = { ...eye, at: positionAt(own, scale(direction, surfaceM + 5000)) };
  let level = roots;
  for (let i = 0; i < 16; i++) {
    const cell = level.find(item => cells.size(item, inside).distanceM === 0)!;
    expect(cell).toBeDefined();
    expect(cells.children(cell, inside)).toContain('cloud-volumes/cells');
    level = [...cells.here(cell, inside)];
  }
  const tower = level.find(item => cells.size(item, inside).distanceM === 0)!;
  cells.flat(tower, inside, out, 1, 1);
  expect((world.about!(tower.address) as { waterKgM3: number }).waterKgM3).toBeGreaterThan(0);
  expect(world.faults).toEqual([]);
  expect((world.about!(address) as { marks: number }).marks).toBeGreaterThan(0);
  world.begin!({ ...ask.request, time: steps(0) });
  expect(world.about!(address)).toBeUndefined();
  expect([...tree.nodesOf(0)]).toEqual([]);
  expect(world.levels({ ...ask, request: { ...ask.request, debug: { ...ask.request.debug, system: undefined } } })).toEqual({});
}, 120_000);

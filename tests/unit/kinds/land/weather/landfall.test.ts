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
import { dirAsked } from '../../../../../src/search/place-asked';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { placeParts } from '../../../../../src/universe/address/place-key';
import { catalogueAddress } from '../../../../../src/universe/catalogue/address';
import { NONE } from '../../../../../src/universe/common';
import { gravity } from '../../../../../src/universe/systems/record';
import { steps, written } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';

const address = '10/263/248/270/0>0/0/0/0/24222>C5';
const river = ['-48.42435041991788', '-156.01211456413472'];
const moment = steps(43_200);
const universe = { seed: 11, how: NONE };

it('opens the live cloud tree and particle frames during Fenoel landfall', async () => {
  const take = facesFor(plugs, universe)(plug);
  const place = valueOf(placeParts(address));
  const site = new FieldSource(universe.seed).host({ ...place, galaxy: valueOf(catalogueAddress(place.galaxy)), ticks: written(moment) });
  const planet = site.body()!;
  const radiusM = planet.radius;
  const direction = valueOf(dirAsked(river));
  const weather = valueOf(await atPlace(take, 'weather', { address, moment }));
  const air = valueOf(weather.at({ direction: [...direction], heightM: 0, cellM: 32 }));
  const seed = byName(universe.seed, 'body', address);
  const water = valueOf(valueOf(await atPlace(take, 'waters', { address, moment })).at({ direction: [...direction], cellM: 32 }));
  const surfaceM = radiusM + weatherSurfaceM(water);
  expect(towerShare({ seed, surfaceM: scale(direction, surfaceM), cellM: 32 }, air.sky.storm.coreHalfWidthM)).toBeGreaterThan(0.9);
  expect(surfaceM - radiusM).toBeCloseTo(150, 0);
  expect(air.sky.storm.topM).toBeGreaterThan(10000);
  const question = { ...universe, take, moment: steps(0), address, bodies: [planet], args: [address, ...river],
    flags: { distance: '32', height: '50', at: '43200', why: '1' } };
  const [verb] = plug.verbs;
  expect(await verb!.answer({ ...question, flags: { distance: '-1' } })).toMatchObject({ ok: false, error: { kind: 'usage' } });
  expect(await verb!.answer({ ...question, flags: { ...question.flags, strike: '1,2,3' } })).toMatchObject({ ok: false, error: { kind: 'usage' } });
  const reading = valueOf(await verb!.answer(question));
  expect(reading).toMatchObject({
    momentTicks: written(moment), why: expect.any(Array), storm: { kindName: 'Cumulonimbus calvus pileus' },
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
    sphere: { id: place.body!, radiusM, temperatureK: planet.warmth, albedo: 0,
      gravity: gravity(planet) as GroundBody['sphere']['gravity'], position: [0, 0, 0] } };
  const eye = { time: moment, at: positionAt(own, scale(direction, surfaceM + 50)), focalPx: 800 } as Eye;
  const ask = { request: { debug: { system: 'cloud-volumes/cells' }, time: moment } } as WorldAsk;
  let woke = 0;
  let done: () => void;
  const ready = new Promise<void>(resolve => { done = resolve; });
  const world = await plug.world.open({ ...universe, take, cause: () => 0, wake: () => { if (++woke === 3) done(); } });
  world.begin!(ask.request);
  const levels = world.levels(ask);
  const layer = levels['cloud-volumes']!, cells = levels['cloud-volumes/cells']!;
  const tree = new VtTree();
  const store = { tree, res: new VtResidency(tree, new VtSlots({ dustSlots: 1 }), 10), frames: [] };
  const home = { address: place.galaxy, galaxy: { address: place.galaxy, stars: { tree: store } } };
  expect([...layer.here(home, eye)]).toEqual([]);
  expect([...layer.here(body, eye)]).toHaveLength(1);
  expect(world.late).toContain(address);
  await ready;
  const opened = [...layer.here(body, eye)][0]!;
  const out = new FlatScene();
  layer.flat(opened, eye, out, 1, 1);
  expect(out.spaces[out.marks.words[7]!]!.frame.parent).toBe(own);
  expect(out.spaces[out.lines.words[7]!]!.frame.parent).toBe(own);
  const roots = [...cells.here(opened, eye)];
  const distant = { ...eye, at: positionAt(own, [0, 0, radiusM * 100]) };
  expect(cells.size(roots[0]!, distant).errorM).toBe(cells.size(roots[0]!, eye).errorM);
  expect(roots.length).toBeGreaterThan(0);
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

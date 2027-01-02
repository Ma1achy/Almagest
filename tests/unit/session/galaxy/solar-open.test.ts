import { beforeAll, expect, it } from 'vitest';
import { len, sub } from '../../../../src/core/math/vec';
import { universeFrame } from '../../../../src/core/physics/frames/coordinates';
import { opensFirst, worldDestination } from '../../../../src/app/destination';
import { atPlace } from '../../../../src/engine/run/fields/addressed';
import { makePage } from '../../../../src/kinds/land/planet/land/page';
import { buildGalaxyStructureContext } from '../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { generateBaseStars } from '../../../../src/makers/cosmos/galaxy/subsystems/stars/starfield/catalogue';
import { STELLAR_POINT_FLOATS } from '../../../../src/makers/cosmos/galaxy/types';
import { world } from '../../../../src/makers/land/planet-sites/land/ground/relief';
import { laidAt } from '../../../../src/makers/shared/laid/face';
import { addressed } from '../../../../src/names';
import { Finder } from '../../../../src/search/find/match';
import { findPlaces } from '../../../../src/search/find/verb';
import { readStar } from '../../../../src/search/distance/service';
import { flightTarget } from '../../../../src/session/flight/address';
import { galaxyIn } from '../../../../src/session/galaxy/frame';
import { held, starOf } from '../../../../src/session/galaxy/star';
import { plugs } from '../../../../src/session/plug/cards';
import { facesFor } from '../../../../src/session/plug/faces';
import { readSystem, seedSystem, type SavedSystem } from '../../../../src/session/star-systems/system';
import { galaxySeed } from '../../../../src/universe/address';
import { HOME, HOME_GALAXY_KEY, HOME_SYSTEM_KEY, HOME_SYSTEM_STAR } from '../../../../src/universe/address/home';
import type { UniverseAsked } from '../../../../src/universe/address/faces';
import { openCatalogue } from '../../../../src/universe/catalogue';
import { commonIn, NONE } from '../../../../src/universe/common';
import { laidSystem } from '../../../../src/universe/systems/laid';
import { bodyOf } from '../../../../src/universe/systems/record';
import { steps } from '../../../../src/universe/time/clock';
import { TODAY } from '../../../../src/universe/time/now';
import { valueOf } from '../../names/value';

const moment = 0n, EARTH = HOME_SYSTEM_KEY + '>Earth', record = laidSystem('sol'), earth = bodyOf(record, 'Earth')!;
let first: UniverseAsked;
beforeAll(() => {
  const { seed, how = NONE } = valueOf(worldDestination(new URLSearchParams(), { left: null, of: () => undefined }));
  first = { seed, how };
});
const facesOf = (universe: UniverseAsked) => facesFor(plugs, universe)({ id: 'solar-open', name: 'Solar open', ticket: 'test', reads: ['ages', 'crust', 'ground', 'climate', 'waters', 'changes', 'minerals'] });

it('opens the universe with the real sky only where nothing else was asked for', () => {
  expect(first).toEqual({ seed: 1, how: commonIn({ systems: { 'laid-records.realSky': 1 } }) });
  expect(opensFirst(new URLSearchParams('seed=1'))).toBe(false);
  const linked = valueOf(worldDestination(new URLSearchParams('seed=1&at=' + HOME_GALAXY_KEY), { left: null, of: () => undefined }));
  expect(linked.how).toBeUndefined();
});

it('has one Sun, whether it is read by its address or met among the stars of the picture', async () => {
  const { params } = valueOf(galaxyIn(openCatalogue({ seed: 1 }), universeFrame(), HOME, TODAY, undefined, first.how));
  const ctx = buildGalaxyStructureContext(params), { buf, count } = generateBaseStars(ctx, 1e-3, 0, 0), at = (count - 1) * STELLAR_POINT_FLOATS;
  const met = starOf(galaxySeed(1, HOME), ctx, held(buf, new Uint32Array(buf.buffer, buf.byteOffset, buf.length), at));
  const read = valueOf(await readStar({ ...first, address: HOME_SYSTEM_KEY, moment }));
  expect(met).toEqual(read.star);
  expect(met.in).toEqual(HOME_SYSTEM_STAR);
  const galaxy = valueOf(laidAt(first, { address: HOME_GALAXY_KEY, moment })).numbers;
  // source: the place of the Sun in the measured record, to the single precision of a row of stars
  expect(len(read.star.at) * read.unitPc / 1000).toBeCloseTo(Math.hypot(galaxy.r0Kpc!, galaxy.zSunKpc!), 4);
});

it('comes to the same Earth by name, by address, by a pick, by a save and by the jobs of the hands', async () => {
  const take = facesOf(first), go = (address: string) => flightTarget(take, first, { address, moment });
  const targets = [];
  for (const name of ['Earth', 'earth', EARTH]) targets.push(valueOf(await go(name)));
  for (const target of targets) expect(target).toEqual(targets[0]);
  expect(targets[0]).toMatchObject({ kind: 'system', address: EARTH, galaxy: HOME_GALAXY_KEY, body: 'Earth' });
  for (const name of ['Sol', 'Moon', 'Mars']) expect(await go(name)).toMatchObject({ ok: true, value: { kind: 'system', galaxy: HOME_GALAXY_KEY } });
  expect(addressed('Earth')).toEqual({ ok: true, value: EARTH });
  expect(addressed('moon')).toEqual({ ok: true, value: 'moon' });
  expect(addressed('Mars>ground 0/2/1/1')).toEqual({ ok: true, value: HOME_SYSTEM_KEY + '>Mars>ground 0/2/1/1' });
  expect(addressed('Sol>Mars')).toEqual({ ok: true, value: HOME_SYSTEM_KEY + '>Mars' });

  const { star } = valueOf(await readStar({ ...first, address: HOME_SYSTEM_KEY, moment }));
  const asked = valueOf(await atPlace(take, 'ages', { address: EARTH, moment }));
  const saved = readSystem(JSON.parse(JSON.stringify({ ...star, mass: 1, star: true } satisfies SavedSystem)))!;
  const roads = { record, asked: asked.system!.system, picked: new Finder(null).system(star), saved: seedSystem(saved, first.how) };
  for (const [road, system] of Object.entries(roads)) {
    expect(system.bodies, road).toEqual(record.bodies);
    expect(system.spec, road).toEqual(record.spec);
  }
});

it('calls the bodies of the record by their own names and finds them from anywhere', async () => {
  const take = facesFor(plugs, first)({ id: 'solar-names', name: 'Solar names', ticket: 'test', reads: ['facts'] });
  const facts = valueOf(await atPlace(take, 'facts', { address: EARTH, moment }));
  expect(facts.name).toEqual({ name: 'Earth', full: 'Earth, Solar System, Milky Way' });
  const find = async (words: string, address: string, how = first.how) => valueOf(await findPlaces({ take, seed: first.seed, how, moment, address, args: [words], flags: {} })).matches.map(match => match.address);
  for (const from of [EARTH, HOME_GALAXY_KEY]) {
    expect(await find('moon', from)).toEqual([HOME_SYSTEM_KEY + '>Moon']);
    expect(await find('Solar System', from)).toEqual([HOME_SYSTEM_KEY]);
  }
  expect(await find('Milky Way', EARTH)).toEqual([HOME_GALAXY_KEY]);
  expect(await find('moon', HOME_GALAXY_KEY, NONE)).toEqual([]);
});

it('makes a page of the ground of Earth from its address', async () => {
  const take = facesOf(first), began = performance.now(), heap = process.memoryUsage().heapUsed;
  const { body, system } = valueOf(await atPlace(take, 'ages', { address: EARTH, moment })), systemMs = performance.now() - began;
  expect(body!.mass).toBe(earth.mass);
  expect(system!.system.bodies).toHaveLength(record.bodies.length);
  const ground = valueOf(await atPlace(take, 'ground', { address: EARTH + '>ground 0/2/1/1', moment })), groundMs = performance.now() - began - systemMs;
  const page = makePage(world(structuredClone(ground.land!), ground.radiusM), 0, 2, 1, 1);
  console.log({ systemMs, groundMs, heldMB: (process.memoryUsage().heapUsed - heap) / 1e6, midM: page.midM });
  expect(Math.abs(len(sub([ground.radiusM, 0, 0], [earth.radius, 0, 0]))) / earth.radius).toBeLessThan(0.01);
  expect(page.height.every(Number.isFinite)).toBe(true);
});

it('dates the Sun from its record: as old as it is today, a white dwarf long after, and nothing before its birth', async () => {
  const at = async (seconds: number) => valueOf(await atPlace(facesOf(first), 'ages', { address: HOME_SYSTEM_KEY, moment: steps(seconds) }));
  expect((await at(0)).ageGyr).toBe(4.6);
  expect((await at(3e8)).ageGyr).toBeCloseTo(4.6 + 3e8 / 31557600e9, 12);
  expect(await at(3e17)).toMatchObject({ phase: 'what is left', stage: 'white-dwarf' });
  expect((await at(-3e17)).phase).toBe('not yet');
});

it('says why there is no Sun in a universe without the real sky', async () => {
  const generated = { seed: 1, how: NONE };
  expect(await readStar({ ...generated, address: HOME_SYSTEM_KEY, moment })).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
});

import { expect, it, vi } from 'vitest';
import { convert, positionAt, type Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { GLYPHS } from '../../../../src/engine/render/glyphs/dots';
import { madeGalaxy } from '../../../../src/engine/render/web/galaxy-work';
import { FlatStars } from '../../../../src/engine/render/debug-picture/points/stars';
import { held, starOf } from '../../../../src/session/galaxy/star';
import { galaxySeed } from '../../../../src/universe/address';
import { HOME } from '../../../../src/universe/address/home';
import { placeKey } from '../../../../src/universe/address/place-key';
import { PC_PER_AU } from '../../../../src/core/physics/frames/coordinates';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { SystemRecords } from '../../../../src/engine/run/worlds/records';
import { WebTree } from '../../../../src/engine/render/web/tree';
import { BareSession } from '../../../../src/session';
import { recovery } from '../../../../src/app/storage/recovery';
import { OpenGalaxies } from '../../../../src/session/galaxy/galaxies';
import { BareSelection } from '../../../../src/session/selection';
import { OpenUniverse } from '../../../../src/session/world';
import { NearbySystems } from '../../../../src/session/worlds/nearby';
import { facesFor } from '../../../../src/session/plug/faces';
import systemReader from '../../../../src/session/star-systems/plug';
import { succeeded } from '../../../../src/core/result';
import { NONE } from '../../../../src/universe/common';
import { SystemCharts } from '../../../../src/session/map/charts';
import { openAddress } from '../../../../src/session/workers/address';
import { SECOND } from '../../../../src/universe/time/clock';
import { AU } from '../../../../src/universe/systems/record';
import { makeSystem } from '../../../../src/universe/systems/make';
import births from '../../../../src/universe/births/plug';
import smallBodies from '../../../../src/makers/cosmos/small-bodies/plug';
import { valueOf } from '../../names/value';

it('gives selected catalogue systems their full place key even when seeds collide', async () => {
  const destination = { at: null, seed: 1 };
  const { opened } = valueOf(await openAddress(destination));
  const session = new BareSession({} as HTMLCanvasElement, destination, {}, () => {}, recovery(undefined));
  session.orbitIn({ frame: opened.frames.scene, params: opened.params }, false);
  const travel = await session.visit();
  const first = [14, 11265, 1, 0, 2] as const, second = [14, 11265, 1, 0, 3] as const;
  const saved = { mass: 1, age: 4.6, metals: 0, stars: 1, seed: 33, at: [.1, .2, .3] as Vec3, star: true };
  travel.stars.open({ ...saved, in: first });
  travel.stars.open({ ...saved, in: second });
  const addresses = [first, second].map(star => placeKey({ galaxy: opened.address, star }));
  expect(travel.stars.size).toBe(2);
  expect(travel.flightFrames().known.filter(frame => frame.kind === 'system').map(frame => frame.id)).toEqual(addresses);
  expect(travel.stars.frame?.id).toBe(addresses[1]);
});

it('keeps both sets of bodies and paths while crossing between stars and retraces the same picture after a detour', async () => {
  const destination = { at: null, seed: 1 };
  const { opened, root, sky } = valueOf(await openAddress(destination));
  const session = new BareSession({} as HTMLCanvasElement, destination, {}, () => {}, recovery(undefined));
  session.orbitIn({ frame: opened.frames.scene, params: opened.params }, false);
  const travel = await session.visit();
  const scene = opened.frames.scene, at: Vec3 = [.1, .2, .3];
  const spec = { mass: 1, age: 4.6, metals: 0, stars: 1 };
  const records = new SystemRecords();
  travel.stars.open({ ...spec, seed: 33, at });
  const first = travel.stars.frame!;
  valueOf(travel.choose(travel.targets[0]!.id));
  expect(travel.target).not.toBe('');
  const across = (x: number) => convert(positionAt(first, [x * AU, 0, 0]), scene).offset;
  records.changes(travel.flightFrames().known);
  travel.stars.open({ ...spec, seed: 13, at: across(10) });
  const second = travel.stars.frame!;
  expect(travel.target).toBe('');
  const framesBefore = travel.flightFrames().known.map(f => f.id);
  const reverse = await session.survey();
  reverse.stars.open({ ...spec, seed: 13, at: across(10) });
  reverse.stars.open({ ...spec, seed: 33, at });
  expect(reverse.flightFrames().known.map(f => f.id)).toEqual(framesBefore);
  const space = { frame: root, cell: scene.cell };
  const universe = new OpenUniverse({ tree: new WebTree(), space }, new OpenGalaxies(sky, root), new SystemCharts());
  const selection = new BareSelection(undefined, undefined, undefined, universe);
  const picture = (x: number, time: bigint) => {
    session.clock.now = time;
    travel.syncClock();
    const frames = travel.flightFrames();
    expect(frames.known.filter(f => f.kind === 'system').map(f => f.id).sort()).toEqual([first.id, second.id].sort());
    const place = positionAt(first, [x * AU, 0, 30 * AU]), flyPos = convert(place, scene).offset;
    const camera = { ...defaultCamera(1280, 720), mode: 'fly' as const, place: { at: place, flyPos }, flyPos };
    const data = { font: GLYPHS, address: opened.address, frames, camera, time, debug: { ...DEBUG }, viewChanged: true,
      systemRecords: records.changes(frames.known), bodies: null, look: true };
    const result = selection.select(data);
    result.finish();
    expect(result.error).toBe('');
    const choices = result.reading.choices;
    if (x <= 10) {
      expect(result.reading.chosen.orbits).toBe(2);
      expect([...selection.scenes.keys()].sort()).toEqual([first.id, second.id].sort());
      for (const { scene } of selection.scenes.values()) expect(scene.time).toBe(time);
      for (const frame of [first, second]) expect(choices.some(c => c.level === 'systems' && c.address.includes(frame.id + '/'))).toBe(true);
    } else expect(result.reading.chosen.systems).toBeUndefined();
    return selection.out.groups.map(g => g.words.slice(0, g.count * g.stride));
  };
  const before = picture(0, SECOND);
  picture(5, SECOND);
  picture(10, SECOND);
  picture(1e8, 86400n * SECOND);
  expect(picture(0, SECOND)).toEqual(before);
  const ground = () => travel.flightFrames().known.find(f => f.id.startsWith(second.id + '/') && f.id.endsWith('/ground'))!;
  const previous = ground(), place = positionAt(previous, [0, 0, 10]), flyPos = convert(place, scene).offset;
  Object.assign(session.camera, { mode: 'fly', flyPos, place: { at: place, flyPos } });
  session.clock.now += SECOND;
  travel.syncClock();
  expect(ground()).not.toBe(previous);
  expect(session.camera.place?.at.frame === ground()).toBe(true);
});

it('opens both neighbours from the star tree without a visit or supplied systems', async () => {
  const seed = 1, { opened, near, root, sky } = valueOf(await openAddress({ at: null, seed }));
  const { frames, params, address } = opened;
  const tree = new WebTree(), galaxies = new OpenGalaxies(sky, root);
  tree.addTile(near.key, near.rows);
  const field = new FlatStars(frames.scene, madeGalaxy(params));
  galaxies.hold(frames.scene, params).stars = field;
  const universe = new OpenUniverse({ tree, space: { frame: root, cell: tree.originCell } }, galaxies);
  const selection = new BareSelection(undefined, undefined, undefined, universe);
  const block = field.base.baseStars;
  const point = held(block, new Uint32Array(block.buffer, block.byteOffset, block.length), 0);
  const star = starOf(galaxySeed(seed, HOME), field.data.structureCtx, point);
  const firstPc = star.at.map(v => v * frames.scene.unitPc) as Vec3;
  const secondPc: Vec3 = [firstPc[0] - 2 * PC_PER_AU, firstPc[1], firstPc[2]];
  const [level, x, y, z, n] = star.in;
  const neighbours = [{ place: star.in, atPc: firstPc }, { place: [level, x, y, z, n + 1] as const, atPc: secondPc }]
    .map(({ place, atPc }) => ({ address: placeKey({ galaxy: address, star: place }), place, atPc, massSun: 1, ageGyr: 4.6 }));
  const nearStars = vi.fn(() => neighbours), clock = 12n * SECOND;
  const system = makeSystem({ seed: star.seed, mass: 1, age: 4.6, metals: 0, stars: 1 });
  const dates = vi.fn(async ({ moment }: { address: string; moment: bigint }) => succeeded({
    phase: 'living' as const, stage: 'main sequence', ageGyr: 4.6, born: 0n, changes: [],
    system: { system, moment, ageGyr: 4.6, tracks: new Map(), water: { innerAu: 0, outerAu: 0 }, gone: new Map() },
  }));
  const take = facesFor([births, smallBodies, {
    id: 'star-tree', name: 'Star tree', ticket: 'star-tree', gives: { 'star-tree': { open: async () => ({
      of: async () => succeeded({ near: nearStars, starsPerPc3: () => succeeded(0) }),
    }) } },
  }, {
    id: 'ages', name: 'Ages', ticket: 'ages', gives: { ages: { open: async () => ({ of: dates }) } },
  }], { seed, how: NONE })(systemReader);
  let count = 0;
  let finish!: () => void;
  let wanted = 1;
  const wake = () => { if (++count === wanted) finish(); };
  const after = (n: number) => { wanted = n; return new Promise<void>(answer => { finish = answer; }); };
  universe.nearby = new NearbySystems(take, NONE, wake);
  const flyPos: Vec3 = [star.at[0] - PC_PER_AU / frames.scene.unitPc, star.at[1], star.at[2] + PC_PER_AU / frames.scene.unitPc];
  const camera = { ...defaultCamera(1280, 720), mode: 'fly' as const, flyPos };
  const picture = () => {
    const result = selection.select({ address, frames, camera, time: clock, debug: { ...DEBUG }, viewChanged: true, font: GLYPHS });
    result.finish();
    return result;
  };
  let loaded = after(1);
  picture();
  await loaded;
  loaded = after(3);
  picture();
  await loaded;
  const result = picture();
  expect(result.error).toBe('');
  expect(nearStars).toHaveBeenCalledWith(flyPos.map(x => x * frames.scene.unitPc), expect.any(Number), Infinity);
  const asked = dates.mock.calls.map(([at]) => at);
  expect(new Set(asked.map(({ moment }) => moment))).toEqual(new Set([clock]));
  expect(new Set(asked.map(({ address }) => address))).toEqual(new Set(neighbours.map(({ address }) => address)));
  // source: OURS, the system, its births and its small bodies each ask once for its age
  expect(asked).toHaveLength(3 * neighbours.length);
  for (const { address } of neighbours) {
    expect(result.reading.choices.some(c => c.level === 'systems' && c.address.startsWith(address + '/'))).toBe(true);
    expect(result.reading.choices.some(c => c.level === 'orbits' && c.address === address)).toBe(true);
    expect(selection.scenes.get(address)?.scene.time).toBe(clock);
  }
}, 60000);

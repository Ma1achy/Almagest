import { valueOf } from '../../names/value';
import { openWeb } from '../../engine/render/web/open';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { expect, it, vi } from 'vitest';
import { designNamed } from '../../../../src/session/worlds/design';
import { facingRows } from '../../../../src/engine/render/camera/flight/orientation';
import { cameraIn, viewAxes } from '../../../../src/engine/render/camera/flight/view-axes';
import { findPlace } from '../../../../src/app/measure/routes/places.dev';
import { resolveStar } from '../../../../src/search/distance/far';
import { cameraPlace, defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { faceOf } from '../../../../src/core/math/geometry/cube';
import { childFrame, convert, type Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { drawnOf } from '../../../../src/engine/simulate/worlds/scene';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { PRESETS } from '../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { ownerBytes } from '../../../../src/engine/run/memory/owner-bytes';
import { makePage } from '../../../../src/kinds/land/planet/land/page/index';
import { world as landWorld } from '../../../../src/makers/land/planet-sites/land/ground/relief';
import { STELLAR_POINT_FLOATS, Word } from '../../../../src/makers/cosmos/galaxy/types';
import { FlatBodies } from '../../../../src/session/bodies';
import { BareSelection } from '../../../../src/session/selection';
import { BareSteer } from '../../../../src/app/flight/steer';
import { STILL } from '../../../../src/ui/controls/pilot';
import type { BareSession } from '../../../../src/session/index';
import { BareTravel } from '../../../../src/session/flight/travel';
import { placeParts } from '../../../../src/universe/address/place-key';
import { wordOf } from '../../../../src/universe/address/index';
import { placeKey } from '../../../../src/universe/address/place-key';
import { keyOf, openCatalogue } from '../../../../src/universe/catalogue/index';
import { steps, UniverseClock } from '../../../../src/universe/time/clock';
import { NONE } from '../../../../src/universe/common';
import { momentAtCosmicGyr } from '../../../../src/universe/ages/cosmic-time';
import { stateAt } from '../../../../src/universe/ages/face';
import { flightFrames } from '../../../../src/universe/time/scene-frames';
import { failed, succeeded } from '../../../../src/core/result';
import { specOf } from '../../../../src/search/find/match';

function visit() {
  const camera = defaultCamera(320, 240);
  const record = new Float32Array(STELLAR_POINT_FLOATS);
  const words = new Uint32Array(record.buffer);
  const place = valueOf(findPlace('ground'));
  const star = resolveStar(place, openCatalogue({ seed: place.seed }), NONE)!;
  record.set(star.at);
  words[Word.seed_id] = wordOf(star.in!);
  Object.assign(camera, { mode: 'fly', flyQuat: [0, 0, 0, 1], flyPos: [star.at[0], star.at[1], star.at[2] + 1] });
  const scene = { ...flightFrames(1).scene, id: keyOf(place.where.galaxy) };
  const session = { camera, clock: new UniverseClock(), changes: new UniverseChanges({ seed: place.seed }), params: PRESETS.spiral, address: keyOf(place.where.galaxy),
    flightFrames: () => (session.travel as BareTravel | undefined)?.flightFrames() ?? { scene, known: [scene] }, gpu: { bodies: null },
    flat: { heldStars: () => [record] }, markDirty: vi.fn(), anticipate: vi.fn(), notice: vi.fn(), travel: undefined as BareTravel | undefined };
  const trip = new BareTravel(session as unknown as BareSession, place.seed);
  const read = vi.spyOn(trip, 'readDate').mockImplementation(async ({ address, moment }) => {
    const found = stateAt({ spec: specOf(star) }, moment);
    if (!found.ok || !found.value.system) return failed({ kind: 'nothing-there', address, what: 'star system' });
    const { system, phase, stage, born } = found.value;
    return succeeded({ ...system, phase, stage, born });
  });
  session.travel = trip;
  return { session, trip, star, read };
}

it('picks a field word at the eye and uses the catalogue address to open its system', async () => {
  const { trip, star, session, read } = visit();
  expect(trip.pick(0, 0)).toBe(false);
  expect(trip.pick(160, 120)).toBe(true);
  expect(session.gpu.bodies).toBeNull();
  await trip.stars.ready;
  expect(read).toHaveBeenCalledWith({ address: placeKey({ galaxy: session.address, star: star.in }), moment: session.clock.now });
  expect(trip.stars.system?.spec.seed).toBe(star.seed);
  expect(trip.targets.length).toBeGreaterThan(0);
  expect(trip.stars.frame!.parent).toBe(session.flightFrames().scene);
  expect(session.gpu.bodies).toBe(trip.stars.scene);
  trip.leave();
  expect(session.gpu.bodies).toBeNull();
});

it('uses the benchmark star with its own age and light, enters a turning ground and asks for pages', async () => {
  const { trip, star, session } = visit(), { camera, clock } = session;
  trip.stars.open({ ...star, star: true, mass: 1 });
  await trip.stars.ready;
  trip.go(valueOf(findPlace('ground')).where.body!);
  // source: session/star-systems/lands.ts, a body stands without its land until the dated land that it asked for is made
  await vi.waitFor(() => { expect(trip.land).toBeDefined(); }, 60_000);
  const steer = new BareSteer(session as unknown as BareSession);
  const wait = (seconds: number) => { for (let i = 0; i < seconds * 120; i++) steer.step(STILL, 1 / 120); };
  expect(steer.land()).toBe(true);
  wait(30);
  expect(steer.walking).toBe(false);
  expect(steer.message).toBe('Waiting for ground');
  const frames = trip.flightFrames();
  const solid = frames.solid!.find(s => s.frame.id.endsWith('/' + trip.target))!;
  const eye = cameraPlace(camera, frames);
  expect(eye.frame.id).toBe(solid.ground.id);
  const here = convert(eye, solid.ground).offset;
  expect(Math.hypot(...here)).toBeGreaterThan(solid.radius + 1.7);
  const ask = vi.fn();
  const world = new BareSelection(new FlatBodies(() => {}, () => ({ ask, stop() {} })), undefined, undefined, openWeb());
  const { result } = world.answer({ camera, frames, debug: { ...DEBUG }, address: session.address, time: clock.now,
    viewChanged: true, bodies: trip.stars.scene, look: true });
  expect(result.error).toBe('');
  expect(result.reading.late.some(x => x.startsWith('ground ') && x.endsWith('/' + trip.target))).toBe(true);
  expect(ask.mock.calls.filter(([job, , , why]) => job.land === trip.land && job.level === 0 && why === 'screen')).toHaveLength(6);
  expect(result.reading.made!.some(item => item.level === 'ground')).toBe(false);
  const ball = result.reading.made!.find(item => item.level === 'systems' && valueOf(placeParts(item.address)).body === trip.target);
  expect(valueOf(placeParts(ball!.address))).toMatchObject({ galaxy: session.address, star: star.in, body: trip.target });
  const up = here.map(x => x / Math.hypot(...here)) as Vec3;
  const name = { face: faceOf(up).face, level: 0, i: 0, j: 0, ball: 0 };
  const land = trip.land!, radiusM = solid.radius;
  const page = makePage(landWorld(land, radiusM), name.face, 0, 0, 0);
  trip.learn({ pages: [{ land, radiusM, name, page }] });
  wait(30);
  expect(steer.walking).toBe(true);
  const groundM = drawnOf(land, radiusM, up)!.high;
  const at = cameraPlace(camera, trip.flightFrames());
  expect(Math.hypot(...convert(at, solid.ground).offset) - radiusM - groundM).toBeCloseTo(1.7);
  expect(ownerBytes(trip.buffers()).heldGrounds).toBeGreaterThan(0);
  trip.go('');
  expect(trip.target).toBe('');
  expect(camera.place!.at.frame.id).toBe(trip.stars.frame!.id);
  trip.leave();
});

it('refuses an unknown body before changing target or moving the camera', async () => {
  const { trip, session } = visit();
  expect(trip.pick(160, 120)).toBe(true);
  await trip.stars.ready;
  const before = structuredClone(session.camera), target = trip.target;
  const failure = { ok: false, error: { kind: 'body', id: 'absent' } };
  expect(trip.berth('absent')).toMatchObject(failure);
  expect(trip.choose('absent')).toMatchObject(failure);
  expect(trip.go('absent')).toBe(false);
  expect(trip.target).toEqual(target);
  expect(session.camera).toEqual(before);
  const { id } = trip.targets.find(body => body.kind === 'planet')!;
  expect(trip.choose(id).ok).toBe(true);
  expect(session.anticipate).toHaveBeenLastCalledWith({ search: { address: expect.stringMatching(new RegExp('>' + id + '$')), dwellMs: 200 } });
  trip.leave();
  expect(session.anticipate).toHaveBeenLastCalledWith();
});

it('withholds open systems outside cosmic time or before the first stars and resumes them later', async () => {
  const { trip, star, session } = visit();
  trip.stars.open({ ...star, star: true, mass: 1 });
  await trip.stars.ready;
  expect(trip.stars.system).toBeTruthy();
  session.clock.now = steps(-5e17);
  trip.syncClock();
  expect(trip.stars.system).toBeNull();
  expect(session.gpu.bodies).toBeNull();
  session.clock.now = momentAtCosmicGyr(.1);
  trip.syncClock();
  expect(trip.stars.system).toBeNull();
  session.clock.now = 0n;
  trip.syncClock();
  await trip.stars.ready;
  expect(trip.stars.system?.spec.seed).toBe(star.seed);
});

it('keeps a named scene upright when its galaxy is turned against the one it is seen from', () => {
  const { session, trip } = visit(), scene = session.flightFrames().scene, turn = Math.PI / 2;
  const turned = { ...scene, rotation: [Math.cos(turn), Math.sin(turn), 0, -Math.sin(turn), Math.cos(turn), 0, 0, 0, 1] };
  session.flightFrames = () => ({ scene: turned, known: [turned] });
  const design = designNamed('kind-w-europa-ridges')!, { look, spheres } = design.scene;
  trip.stars.openDesign(design);
  const stage = trip.stars.frame!, rows = facingRows(look!.fwd, look!.up);
  trip.put({ at: look!.eye, rows: rows.flat() }, stage);
  const world = spheres.find(body => body.id === design.body)!;
  const seen = viewAxes(session.camera, trip.flightFrames(), trip.ground(design.body)!), up = seen[1]!.map(x => -x);
  const radial = convert({ frame: stage, cell: [0, 0, 0], offset: look!.eye }, trip.ground(design.body)!).offset;
  expect(up.reduce((sum, x, i) => sum + x * radial[i]!, 0) / Math.hypot(...radial)).toBeGreaterThan(.98);
  expect(Math.hypot(...radial)).toBeGreaterThan(world.radiusM);
  trip.place(stage).rows.forEach((x, i) => expect(x).toBeCloseTo(rows.flat()[i]!, 6));
});

it('opens a design at once and lays the galaxy of its own round it when that is found, without moving the eye', async () => {
  const { session, trip } = visit(), design = designNamed('kind-w-europa-ridges')!, { look, frame } = design.scene;
  const turn = 1.1, turned = [Math.cos(turn), Math.sin(turn), 0, -Math.sin(turn), Math.cos(turn), 0, 0, 0, 1];
  const root = { ...session.flightFrames().scene.parent! };
  const galaxy = childFrame(root, { id: '10/365/249/259/0', kind: 'galaxy', unitPc: 1800, cell: [3, 1, 2], rotation: turned, radius: 40 });
  let found: (axes: unknown) => void = () => {};
  Object.assign(session, {
    axesNear: (wish: unknown) => { expect(wish).toEqual(design.home.wish); return new Promise(done => { found = done; }); },
    useAxes: ({ frame: scene }: { frame: typeof galaxy }) => {
      Object.assign(session.camera, cameraIn(session.camera, session.flightFrames(), scene));
      session.address = scene.id;
      trip.inScene({ scene, known: [scene] });
    },
  });
  const host = trip.openDesign(design);
  expect(host.frame, 'the ground does not wait for its galaxy').toBe(frame);
  trip.put({ at: look!.eye, rows: facingRows(look!.fwd, look!.up).flat() }, host.frame!);
  const before = trip.place(), ground = () => convert(cameraPlace(session.camera, trip.flightFrames()), trip.ground(design.body)!).offset, stood = ground();
  found(succeeded({ frame: galaxy, params: session.params }));
  await vi.waitFor(() => expect(host.frame!.parent!.parent).toBe(galaxy));
  const after = trip.place();
  after.at.forEach((x, i) => expect(Math.abs(x - before.at[i]!)).toBeLessThan(1e-3));
  after.rows.forEach((x, i) => expect(x).toBeCloseTo(before.rows[i]!, 6));
  ground().forEach((x, i) => expect(Math.abs(x - stood[i]!)).toBeLessThan(1e-3));
  expect(host.frame!.id).toBe(frame.id);
  expect(host.frame!.parent!.id, 'every address in the design stays').toBe('kind-w-europa-ridges');
  const inGalaxy = convert({ frame: host.frame!, cell: [0, 0, 0], offset: [0, 0, 0] }, galaxy).offset;
  inGalaxy.forEach((x, i) => expect(x).toBeCloseTo(design.home.spot[i]!, 6));
});

it('gives a design the same place among the galaxies each time and two designs different ones', () => {
  const homes = ['kind-spring-air', 'kind-spring-pool', 'kind-w-europa-ridges', 'mars-ground'].map(name => JSON.stringify(designNamed(name)!.home));
  expect(new Set(homes).size).toBe(homes.length);
  expect(JSON.stringify(designNamed('kind-spring-air')!.home)).toBe(homes[0]);
});

it('looks the same way each time it comes back to a design, whichever galaxy it comes from', async () => {
  const { session, trip } = visit(), root = session.flightFrames().scene.parent!;
  const names = ['kind-w-europa-ridges', 'kind-spring-air'], designs = names.map(name => designNamed(name)!);
  const galaxies = designs.map((_, n) => {
    const turn = 1.1 + n;
    return childFrame(root, { id: `10/${n}/1/1/0`, kind: 'galaxy', unitPc: 1800, cell: [30 * n, 1, 2], rotation: [Math.cos(turn), 0, Math.sin(turn), 0, 1, 0, -Math.sin(turn), 0, Math.cos(turn)], radius: 40 });
  });
  Object.assign(session, {
    axesNear: async (wish: unknown) => succeeded({ frame: galaxies[designs.findIndex(design => design.home.wish === wish)]!, params: session.params }),
    useAxes: ({ frame: scene }: { frame: (typeof galaxies)[0] }) => {
      Object.assign(session.camera, cameraIn(session.camera, session.flightFrames(), scene));
      session.address = scene.id;
      trip.inScene({ scene, known: galaxies });
    },
  });
  for (const n of [0, 1, 0, 1]) {
    const design = designs[n]!, { look } = design.scene, host = trip.openDesign(design);
    trip.put({ at: look!.eye, rows: facingRows(look!.fwd, look!.up).flat() }, host.frame!);
    await vi.waitFor(() => expect(session.address).toBe(galaxies[n]!.id));
    await vi.waitFor(() => expect(host.frame!.parent!.parent!.id).toBe(galaxies[n]!.id));
    trip.place().rows.forEach((x, i) => expect(x, names[n]).toBeCloseTo(facingRows(look!.fwd, look!.up).flat()[i]!, 6));
    const seen = viewAxes(session.camera, trip.flightFrames(), galaxies[n]!);
    seen[2]!.forEach((x, i) => expect(-x, 'a seated design is not turned in its galaxy').toBeCloseTo(look!.fwd[i]!, 6));
  }
});

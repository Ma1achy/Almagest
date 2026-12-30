import { valueOf } from '../../names/value';
import { openWeb } from '../../engine/render/web/open';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { expect, it, vi } from 'vitest';
import { findPlace } from '../../../../src/app/measure/routes/places.dev';
import { resolveStar } from '../../../../src/search/distance/far';
import { cameraPlace, defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { faceOf } from '../../../../src/core/math/geometry/cube';
import { convert, type Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { drawnOf } from '../../../../src/engine/simulate/worlds/scene';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { PRESETS } from '../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { ownerBytes } from '../../../../src/engine/run/memory/owner-bytes';
import { makePage } from '../../../../src/kinds/land/planet/land/page/index';
import { world as landWorld } from '../../../../src/makers/land/planet-sites/land/ground/relief';
import { RADIATIVE_SPLAT_3D_FLOATS, Word } from '../../../../src/makers/cosmos/galaxy/types';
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
  const record = new Float32Array(RADIATIVE_SPLAT_3D_FLOATS);
  const words = new Uint32Array(record.buffer);
  const place = valueOf(findPlace('ground'));
  const star = resolveStar(place, openCatalogue({ seed: place.seed }), NONE)!;
  record.set(star.at);
  words[Word.seed_id] = wordOf(star.in!);
  Object.assign(camera, { mode: 'fly', flyQuat: [0, 0, 0, 1], flyPos: [star.at[0], star.at[1], star.at[2] + 1] });
  const session = { camera, clock: new UniverseClock(), changes: new UniverseChanges({ seed: place.seed }), params: PRESETS.spiral, address: keyOf(place.where.galaxy),
    flightFrames: () => (session.travel as BareTravel | undefined)?.flightFrames() ?? flightFrames(1), gpu: { bodies: null },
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
  expect(trip.land).toBeDefined();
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

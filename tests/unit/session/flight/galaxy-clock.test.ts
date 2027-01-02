import { afterEach, expect, it, vi } from 'vitest';
import { lightSpeedKmS } from '../../../../src/core/physics/cosmology/numbers';
import { childFrame, convert, PC_PER_KM, UNIVERSE_CELL_PC, type Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { Reframed } from '../../../../src/core/physics/frames/reframe';
import { failed } from '../../../../src/core/result';
import { GalaxyRide } from '../../../../src/engine/render/camera/flight/follow';
import { cameraPlace, cameraRotationMatrix } from '../../../../src/engine/render/camera/flight/state';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { FlatView } from '../../../../src/engine/render/debug-picture/view';
import { bareCamera } from '../../../../src/session/flight/galaxy-eye';
import { OpenGalaxies } from '../../../../src/session/galaxy/galaxies';
import { galaxyPicture } from '../../../../src/session/galaxy/picture-time';
import { openAddress } from '../../../../src/session/workers/address';
import { NONE } from '../../../../src/universe/common';
import { steps } from '../../../../src/universe/time/clock';
import { litNowAt } from '../../../../src/universe/time/now';
import { markPositions } from '../../../../src/engine/render/debug-picture/mark-positions.dev';
import { valueOf } from '../../names/value';
import { visit } from '../visit';

vi.mock('../../../../src/session/web/reach', async original => ({
  ...await original<typeof import('../../../../src/session/web/reach')>(), REACH: [0, 0, 0, 0, 0, 0, 0],
}));

vi.mock('../../../../src/session/workers/crew', async original => {
  const actual = await original<typeof import('../../../../src/session/workers/crew')>();
  const { FlatBodies } = await import('../../../../src/session/bodies');
  return { ...actual, pageCrew: (wake: Parameters<typeof actual.pageCrew>[0]) => ({
    ...actual.pageCrew(wake), ground: async () => new FlatBodies(() => {}, () => ({ ask() {}, stop() {} })),
  }) };
});

vi.mock('../../../../src/session/plug/cards', async original => {
  const actual = await original<typeof import('../../../../src/session/plug/cards')>();
  return { ...actual, plugs: actual.plugs.filter(plug => plug.id !== 'things') };
});

afterEach(() => { vi.unstubAllGlobals(); });

it('keeps the eye and drawn galaxy together through play, a jump and a return', async () => {
  const destination = { at: null, seed: 1 };
  const faults: unknown[] = [];
  vi.stubGlobal('reportError', (cause: unknown) => { faults.push(cause); });
  await import('../../../../src/session/workers/crew');
  const opened = await visit(destination), { session, settle, turn } = opened;
  session.debug.system = 'bare';
  const flat = session.flat!;
  const until = async (ready: () => boolean) => {
    // source: OURS, the hands work in slices of time, so a slow machine needs more turns for the same work: only turns in which no hand was given any are counted
    for (let still = 0, works = opened.works; still < 240 && !ready(); still = opened.works === works ? still + 1 : 0, works = opened.works) {
      await turn();
      if (flat.numbers.requests === flat.numbers.replies) await vi.dynamicImportSettled();
    }
    expect(faults).toEqual([]);
    if (!ready()) {
      const reading = flat.answer?.reading;
      expect.fail(JSON.stringify({ asked: String(session.clock.now), answered: String(reading?.eye.time),
        at: reading?.eye.at.frame.id, unitPc: reading?.eye.frames.scene.unitPc, late: reading?.late.slice(-5), faults: reading?.faults.slice(0, 5),
        requests: flat.numbers.requests, replies: flat.numbers.replies }));
    }
  };
  const scene = () => session.flightFrames().scene;
  const eye = () => cameraPlace(session.camera, session.flightFrames());
  const replyAtClock = () => flat.answer?.reading.eye.time === session.clock.now;
  const localMarks = (most = Infinity) => {
    const { marks, spaces } = flat.scene;
    const out = new Uint32Array(Math.min(most, marks.count) * marks.stride);
    let count = 0;
    for (let i = 0; i < marks.count && count < most; i++) {
      const from = i * marks.stride;
      if (spaces[marks.words[from + 7]!]!.frame.id !== session.address) continue;
      out.set(marks.words.subarray(from, from + marks.stride), count++ * marks.stride);
    }
    return out.slice(0, count * marks.stride);
  };
  const pixels = (marks: Uint32Array) => {
    const view = new FlatView();
    view.update(session.camera, session.flightFrames(), flat.scene.spaces);
    const sample = marks.subarray(0, 64 * flat.scene.marks.stride);
    const points = markPositions(view.rows.floats, sample), result: [number, number][] = [];
    for (let i = 0; i < points.length; i += 4) {
      result.push([points[i]! / points[i + 3]! * session.camera.width / 2,
        points[i + 1]! / points[i + 3]! * session.camera.height / 2]);
    }
    return result;
  };

  try {
    // source: by hand in Node, 2 January 2027, the galaxy comes after some 500 turns of a page with one hand
    await settle();
    await until(() => flat.starFrame === session.address && localMarks(1).length > 0);
    const originalFrame = structuredClone(scene()), originalEye = structuredClone(eye()), marks = localMarks(), at = pixels(marks);
    const first = await openAddress({ ...destination, at: session.address });
    expect(scene()).toEqual(valueOf(first).opened.frames.scene);

    const stepS = UNIVERSE_CELL_PC / PC_PER_KM / lightSpeedKmS;
    session.clock.pass(1, stepS);
    const played = valueOf(await openAddress({ ...destination, at: session.address, time: session.clock.now })).opened.frames.scene;
    await until(replyAtClock);
    expect.soft(flat.answer!.reading.eye.frames.scene).toEqual(originalFrame);
    const next = localMarks();
    expect.soft(next.length === marks.length && next.every((word, i) => word === marks[i])).toBe(true);
    const after = pixels(next);
    expect.soft(Math.max(...at.map(([x, y], i) => after[i] ? Math.hypot(x - after[i]![0], y - after[i]![1]) : Infinity))).toBeLessThan(.01);
    await until(() => !!flat.answer?.reading.chosen.stars && flat.numbers.late === 0);
    expect.soft(scene()).toEqual(played);
    const distancePc = (place: ReturnType<typeof eye>) => Math.hypot(...place.offset) * place.frame.unitPc;
    expect.soft(distancePc(eye())).toBeCloseTo(distancePc(originalEye), 8);

    session.clock.now = steps(-1.5e17);
    const far = valueOf(await openAddress({ ...destination, at: session.address, time: session.clock.now })).opened.frames.scene;
    await until(() => replyAtClock() && flat.numbers.late === 0);
    expect.soft((flat.answer!.reading.chosen.stars ?? 0)).toBeGreaterThan(0);
    expect.soft(localMarks(1).length).toBeGreaterThan(0);
    expect.soft(scene()).toEqual(far);
    expect.soft(flat.answer!.reading.eye.frames.scene).toEqual(far);

    session.clock.now = 0n;
    await until(() => replyAtClock() && flat.numbers.late === 0);
    expect.soft(scene()).toEqual(originalFrame);
    expect.soft(eye()).toEqual(originalEye);
    expect.soft(pixels(localMarks())).toEqual(at);

    const travel = await session.visit();
    expect(await travel.visitSaved({ seed: 33, mass: 1, age: 8, metals: 0, at: [.1, .2, .3] })).toBe(true);
    const system = travel.stars.frame!;
    const ground = travel.grounded[0]!;
    travel.stars.keep(ground.id);
    const solid = travel.flightFrames().solid!.find(body => body.frame.id.endsWith('/' + ground.id))!;
    const rows = [-1, 0, 0, 0, 1, 0, 0, 0, 1];
    const local = async (frame: typeof system, offset: Vec3, name: string) => {
      travel.put({ at: offset, rows }, frame);
      expect(eye().frame.id, name).toBe(frame.id);
      const from = structuredClone(eye()), direction = structuredClone(session.camera.flyQuat);
      session.clock.now = steps(-1.5e17);
      await until(() => replyAtClock() && scene().unitPc === far.unitPc);
      expect.soft(scene(), name).toEqual(far);
      expect.soft(eye().frame.id, name).toBe(from.frame.id);
      expect.soft(eye().offset, name).toEqual(from.offset);
      expect.soft(convert(eye(), scene()).frame, name).toEqual(far);
      session.clock.now = 0n;
      await until(() => replyAtClock() && scene().unitPc === originalFrame.unitPc);
      expect.soft(eye(), name).toEqual(from);
      expect.soft(session.camera.flyQuat, name).toEqual(direction);
    };
    await local(system, [1e10, 2e10, 3e10], 'by the star');
    await local(solid.ground, [solid.radius + 50, 0, 0], 'on the ground');

    session.leave();
    Object.assign(session.camera, { flyPos: [1000, -400, 230], place: undefined });
    const free = structuredClone(eye());
    expect(free.frame.kind).toBe('universe');
    session.clock.now = steps(-1.5e17);
    await until(() => replyAtClock() && scene().unitPc === far.unitPc);
    expect(eye()).toEqual(free);
  } finally {
    session.gpu.close();
  }
});

it('keeps physical orbit distance and the disc-relative axes when the galaxy tilts and changes scale', async () => {
  const { opened, root } = valueOf(await openAddress({ at: null, seed: 1 }));
  const { scene } = opened.frames, camera = bareCamera(), ride = new GalaxyRide();
  const tilt = childFrame(root, { ...scene, unitPc: scene.unitPc * 1.4, rotation: [0, 0, 1, 0, 1, 0, -1, 0, 0] });
  const moved = new Reframed(tilt), along = ride.move(camera, opened.frames, moved);
  const before = cameraPlace(camera, opened.frames), after = cameraPlace(along, moved.flight(opened.frames));
  expect(cameraRotationMatrix(along)).toEqual(cameraRotationMatrix(camera));
  expect(after.offset.map(x => x * tilt.unitPc)).toEqual(before.offset.map(x => expect.closeTo(x * scene.unitPc, 8)));
  const back = ride.move(along, moved.flight(opened.frames), new Reframed(scene));
  expect(cameraPlace(back, opened.frames)).toEqual(before);
});

it('keeps the last place when the catalogue cannot place a galaxy and recovers on return', async () => {
  const { opened, sky, root, near, now } = valueOf(await openAddress({ at: null, seed: 1 }));
  const time = steps(-1.5e17), past = valueOf(litNowAt(NONE, time));
  const galaxies = new OpenGalaxies(sky, root, undefined, undefined, undefined, now);
  galaxies.hold(opened.frames.scene, opened.params, 0, near.key);
  const recordNow = sky.recordNow.bind(sky);
  vi.spyOn(sky, 'recordNow').mockImplementation((address, eta) => eta === past.eta ?
    failed({ kind: 'merged', address, slot: 0, message: 'It has merged by then' }) : recordNow(address, eta));
  const request = { address: opened.address, time, camera: bareCamera(), frames: opened.frames, debug: DEBUG, viewChanged: true };
  galaxies.useEpoch(past);
  const missing = galaxyPicture(galaxies, request);
  expect(missing.time).toMatchObject({ ok: false, error: { kind: 'merged' } });
  expect(missing.request).toBe(request);
  galaxies.useEpoch(now);
  const back = galaxyPicture(galaxies, { ...request, time: 0n });
  expect(valueOf(back.time!).frame).toEqual(opened.frames.scene);
  expect(back.request.frames).toBe(opened.frames);
});

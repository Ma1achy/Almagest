import { valueOf } from '../../../names/value';
import { openWeb } from '../web/open';
import { afterEach, expect, it, vi } from 'vitest';
import { cameraFocalPx, cameraFrame, cameraRotationMatrix, defaultCamera, widened, type CameraState } from '../../../../../src/engine/render/camera/flight/state';
import { STORE, texelM } from '../../../../../src/core/math/geometry/cube';
import { positionAt, childFrame, PC_PER_KM } from '../../../../../src/core/physics/frames/coordinates';
import { TURN_ROOM, type BareAnswer, type BareRequest } from '../../../../../src/engine/render/frame/choice';
import { DEBUG } from '../../../../../src/engine/run/config/debug-overlay';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { pageMaker } from '../../../../../src/kinds/land/planet/land/page/maker';
import type { PageJob } from '../../../../../src/kinds/land/planet/land/page/work';
import { openAddress } from '../../../../../src/session/workers/address';
import { FlatBodies } from '../../../../../src/session/bodies';
import { OpenGalaxies } from '../../../../../src/session/galaxy/galaxies';
import { BareSelection } from '../../../../../src/session/selection';
import { OpenUniverse } from '../../../../../src/session/world';
import { keyOf } from '../../../../../src/universe/catalogue/index';
import { SECOND } from '../../../../../src/universe/time/clock';
import { HOME } from '../../../../../src/universe/address/home';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { WebTree } from '../../../../../src/engine/render/web/tree';
import { pageWorker } from '../../../session/workers/worker';

const MARKS = { ...DEBUG, system: 'bare' };

afterEach(() => { vi.unstubAllGlobals(); });

it('widens a picture without a change of its detail, for every kind of camera', () => {
  const orbit = defaultCamera(640, 360), fly = { ...orbit, mode: 'fly' as const, fovYDeg: 60 };
  for (const camera of [orbit, fly, { ...orbit, sensorShortMm: 24, focalLength_mm: 35 }]) {
    const wide = widened(camera, TURN_ROOM);
    expect(cameraFocalPx(wide)).toBeCloseTo(cameraFocalPx(camera), 9);
    expect([wide.width, wide.height]).toEqual([800, 450]);
  }
});

it('shows the galaxies about the first place at once, then their stars, and the same again from the same place', async () => {
  await expect(openAddress({ at: null, seed: 0 })).resolves.toMatchObject({ ok: false, error: { message: expect.stringContaining('seed') } });
  await expect(openAddress({ at: 'bad', seed: 1 })).resolves.toMatchObject({ ok: false, error: { message: expect.stringContaining('galaxy') } });
  const { opened: { frames, address }, ask, structures } = await pageWorker({ seed: 1, at: null });
  expect(address).toBe(keyOf(HOME));
  expect(frames.scene.id).toBe(address);
  const camera = defaultCamera(320, 240);
  const request: BareRequest = { address, frames, camera, time: SECOND, debug: MARKS, viewChanged: true, measure: true };
  const first = await ask({ ...request, afresh: true });
  expect(first.standsFor).toBeGreaterThan(5);
  expect(first.reading).toMatchObject({ faults: [], late: expect.arrayContaining(['galaxies']), eye: { address, time: SECOND } });
  expect(first.web!.words!.length).toBe(12 * first.galaxies);
  expect(structures).toEqual([]);
  let last = first;
  while (last.reading.late.length) last = await ask({ ...request, wake: true });
  expect(last.reading.faults).toEqual([]);
  expect(last.reading.choices.filter(c => c.level === 'stars').map(c => c.address)).toContain(address + '/stars');
  expect(last.reading.bytes).toBeGreaterThan(500 * 48);
  expect(structures).toHaveLength(1);
  const there = await ask(request);
  await ask({ ...request, camera: { ...camera, azDeg: camera.azDeg + 75 } });
  let back = await ask(request);
  while (back.reading.late.length) back = await ask({ ...request, wake: true });
  const stars = (a: BareAnswer) => a.reading.choices.filter(c => c.level !== 'web' && c.level !== 'sea');
  expect(stars(back)).toEqual(stars(there));
});

it('has the stars of an eye that turned on while the answer was made', async () => {
  const { opened, sky, root, near } = valueOf(await openAddress({ at: keyOf(HOME), seed: 1 }));
  const { scene } = opened.frames, tree = new WebTree([...scene.cell]), galaxies = new OpenGalaxies(sky, root);
  tree.addTile(near.key, near.rows);
  const world = new BareSelection(undefined, undefined, undefined, new OpenUniverse({ tree, space: { frame: root, cell: scene.cell } }, galaxies));
  const around = defaultCamera(640, 360), half = Math.PI / 360;
  const outside = (deg: number): CameraState => ({ ...around, zoom: 16 * around.zoom, azDeg: around.azDeg + deg });
  const inside = (deg: number): CameraState => ({ ...around, mode: 'fly', fovYDeg: 60, flyPos: [1, 0, .02],
    flyQuat: [Math.cos(deg * half), Math.cos(deg * half), Math.sin(deg * half), Math.sin(deg * half)].map(x => x * Math.SQRT1_2) as [number, number, number, number] });
  const choose = async (camera: CameraState, room: number) => {
    const request = { address: opened.address, frames: opened.frames, camera, room, debug: MARKS, time: SECOND, viewChanged: true };
    let { reading } = world.answer(request).result;
    while (galaxies.make(Infinity) || galaxies.sought.length) {
      await new Promise(done => setTimeout(done, 0));
      ({ reading } = world.answer(request).result);
    }
    expect(reading.faults).toEqual([]);
    expect(reading.late).toEqual([]);
  };
  const sees = (camera: CameraState, at: number[]) => {
    const { origin, shift } = cameraFrame(camera), r = cameraRotationMatrix(camera), focal = cameraFocalPx(camera);
    const d = origin.map((x, k) => at[k]! - x);
    const [x, y, z] = [0, 3, 6].map(k => r[k]! * d[0]! + r[k + 1]! * d[1]! + r[k + 2]! * d[2]!) as [number, number, number];
    return Math.abs(x) * focal < (shift - z) * camera.width / 2 && Math.abs(y) * focal < (shift - z) * camera.height / 2;
  };
  const seen = (camera: CameraState) => {
    const { marks: { count, stride, words, floats }, spaces } = world.out, found = new Set<string>();
    for (let i = 0; i < count * stride; i += stride) {
      const at = Array.from(floats.subarray(i, i + 3));
      if (spaces[words[i + 7]!]!.frame.id === scene.id && sees(camera, at)) found.add(at.join('/'));
    }
    return found;
  };
  const lacking = async (eye: (deg: number) => CameraState, deg: number, room: number) => {
    await choose(eye(deg), 0);
    const whole = seen(eye(deg));
    await choose(eye(0), room);
    const before = seen(eye(deg));
    const lost = [...whole].filter(p => !before.has(p)), wide = widened(eye(0), room);
    return { lost: lost.length, whole: whole.size, within: lost.filter(p => sees(wide, p.split('/').map(Number))).length };
  };
  expect(await lacking(inside, 5, TURN_ROOM)).toMatchObject({ lost: 0, within: 0 });
  expect(await lacking(outside, 2, TURN_ROOM)).toMatchObject({ lost: 0, within: 0 });
  expect((await lacking(outside, 10, TURN_ROOM)).within).toBe(0);
  const cut = await lacking(outside, 2, 0);
  expect(cut.whole).toBeGreaterThan(1000);
  expect(cut.lost).toBeGreaterThan(0);
});

it('asks the crew for all six named ground roots once before opening their detail', async () => {
  const frames = flightFrames(1), unitPc = PC_PER_KM / 1000;
  const system = childFrame(frames.scene, { kind: 'system', id: 'system', unitPc, radius: 1e10 });
  const ground = childFrame(system, { kind: 'body', id: 'system/moon/ground', unitPc });
  const camera = defaultCamera(100, 100);
  camera.mode = 'fly';
  camera.flyPos = [0, 0, 0];
  camera.place = { at: positionAt(ground, [0, 0, 2e6]), flyPos: camera.flyPos };
  const request: BareRequest = {
    address: 'home', time: SECOND, viewChanged: true, measure: true, debug: MARKS,
    frames: { scene: frames.scene, known: [system, ground] }, camera,
    bodies: { frame: system, time: SECOND, detailed: 0, spheres: [{
      id: 'moon', radiusM: 1e6, position: [0, 0, 0], temperatureK: 0, land: { seed: 1, gravity: 3, oldestGyr: 4 },
    }] },
  };
  const order: number[] = [], crewDone: (() => void)[] = [];
  const jobs = new Jobs({
    size: 1, stop() {},
    async run(_, __, job) {
      order.push((job as PageJob).face);
      await new Promise<void>(resolve => { crewDone.push(resolve); });
      return { page: { height: new Float32Array(STORE * STORE * 2), midM: 0, lowM: 0, highM: 0 }, ms: 1 };
    },
  });
  const world = new BareSelection(new FlatBodies(() => {}, () => pageMaker(undefined, jobs)), undefined, undefined, openWeb());
  const first = world.answer(request).result;
  expect(first.reading.faults).toEqual([]);
  // source: session/things/ground.ts choiceShareMs, a slow machine carries the first choice on into the next picture and says so
  expect(first.reading.late.filter(what => what !== 'ground passing to finer')).toEqual(['ground detail', `ground ${frames.scene.id}/system/moon`]);
  expect(first.patches).toBe(0);
  world.answer(request);
  while (jobs.count.made < 6) { crewDone.shift()?.(); await new Promise(resolve => setImmediate(resolve)); }
  expect(order).toEqual([0, 1, 2, 3, 4, 5]);
  // source: session/things/ground.ts drawable, a ground that is new to the eye stands once the column under the eye is there too
  expect(world.answer(request).result.patches).toBe(0);
  let next = world.answer(request).result;
  while (!next.patches) { crewDone.shift()?.(); await new Promise(resolve => setImmediate(resolve)); next = world.answer(request).result; }
  expect(next.patches).toBe(6);
  expect(next.reading.bytes).toBeGreaterThan(0);
  const radiusM = request.bodies!.spheres[0]!.radiusM, cellM = texelM(radiusM, 0);
  const close = { ...camera, place: { ...camera.place, at: positionAt(ground, [cellM, 2 * cellM, radiusM + 4 * cellM]) } };
  const detail = world.answer({ ...request, camera: close }).result.reading;
  // source: 1a5d02b22, a page that is not there is no cell of the picture, and its ground says that it lacks some
  expect(detail.late).toContain(`ground pages of ${frames.scene.id}/system/moon`);
  jobs.stop();
});

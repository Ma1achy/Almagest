import { afterEach, expect, it, vi } from 'vitest';
import { cameraFocalPx, cameraFrame, cameraRotationMatrix, defaultCamera, widened, type CameraState } from '../../src/core/camera';
import { STORE } from '../../src/core/cube';
import { at, childFrame, PC_PER_KM } from '../../src/core/frames';
import { TURN_ROOM, type BareAnswer, type BareRequest, type Opening } from '../../src/engine/bare-choice';
import { DEBUG } from '../../src/engine/config';
import { Jobs } from '../../src/engine/jobs';
import { pageMaker } from '../../src/kinds/planet/land/page-maker';
import type { PageJob } from '../../src/kinds/planet/land/work';
import * as procedural from '../../src/makers/galaxy/procedural';
import { openAddress } from '../../src/session/bare/address';
import { FlatBodies } from '../../src/session/bare/bodies';
import { BareSelection } from '../../src/session/bare/selection';
import { keyOf } from '../../src/universe/catalogue';
import { SECOND } from '../../src/universe/clock';
import { HOME } from '../../src/universe/home';
import { flightFrames } from '../../src/universe/scene-frames';

afterEach(() => { vi.unstubAllGlobals(); });

it('widens a picture without a change of its detail, for every kind of camera', () => {
  const orbit = defaultCamera(640, 360), fly = { ...orbit, mode: 'fly' as const, fovYDeg: 60 };
  for (const camera of [orbit, fly, { ...orbit, sensorShortMm: 24, focalLength_mm: 35 }]) {
    const wide = widened(camera, TURN_ROOM);
    expect(cameraFocalPx(wide)).toBeCloseTo(cameraFocalPx(camera), 9);
    expect([wide.width, wide.height]).toEqual([800, 450]);
  }
});

it('opens the standalone worker before taking frame requests and transfers its catalogue marks', async () => {
  const replies: ({ opened: Opening } | BareAnswer)[] = [];
  const scope = {
    onmessage: null! as (message: { data: unknown }) => void,
    postMessage(message: typeof replies[number], options?: StructuredSerializeOptions) {
      replies.push(structuredClone(message, options));
    },
  };
  vi.stubGlobal('self', scope);
  await import('../../src/session/bare/address.worker');
  scope.onmessage({ data: { seed: 1, at: null } });
  const first = replies.shift()!;
  if (!('opened' in first)) throw Error('Expected the address before any frame');
  const { frames, address } = first.opened;
  expect(address).toBe(keyOf(HOME));
  const request: BareRequest = { address, frames, epoch: 1, empty: true, camera: defaultCamera(), time: SECOND,
    debug: { ...DEBUG }, viewChanged: true };
  scope.onmessage({ data: request });
  const next = replies.shift()!;
  if (!('reading' in next)) throw Error('Expected a frame after opening');
  expect(request.catalogue).toBeUndefined();
  expect(next.galaxies).toBeGreaterThan(0);
  expect(next.reading.eye.address).toBe(address);
  expect(next.reading.eye.time).toBe(SECOND);
  expect(next.edits[2]!.data.byteLength).toBe(next.reading.bytes);
  expect(next.reading.faults).toEqual([]);
  await import('../../src/session/bare/worker');
  scope.onmessage({ data: request });
  expect(replies.shift()).toMatchObject({ galaxies: 0, reading: { faults: [], bytes: 0 } });
});

it('opens a real catalogue address, draws its own star cells and revisits the same choices and rows', () => {
  expect(() => openAddress({ at: null, seed: 0 })).toThrow('seed');
  expect(() => openAddress({ at: 'bad', seed: 1 })).toThrow('galaxy');
  const { opened, around } = openAddress({ at: keyOf(HOME), seed: 1 }), edits = [...around()], keys = edits.flatMap(e => e.keys);
  expect(opened.address).toBe(keyOf(HOME));
  expect(keys.length).toBeGreaterThan(0);
  expect(keys).not.toContain(opened.address);
  expect(edits[0]!.reset).toBe(true);
  const world = new BareSelection();
  for (const edit of edits) world.catalogue.stage(edit);
  const camera = defaultCamera(320, 240);
  const request: BareRequest = {
    ...opened, epoch: 1, empty: false, camera, debug: { ...DEBUG }, time: SECOND, viewChanged: true,
    publishCatalogue: true, measure: true,
    params: { ...opened.params, qualityTier: 'laptop_32k', nStellar: 100, nDustEmit: 10, nFgStars: 10 },
  };
  function record(input: BareRequest) {
    const { result } = world.answer(input);
    const { reading } = result;
    expect(reading.faults).toEqual([]);
    const { marks } = world.out;
    return { choices: reading.choices, bytes: reading.bytes, rows: marks.words.slice(0, marks.count * marks.stride) };
  }
  const first = record(request);
  expect(first.choices.some(c => c.level === 'stars')).toBe(true);
  expect(first.choices.some(c => c.level === 'web')).toBe(true);
  const again = { ...request, params: undefined, publishCatalogue: undefined };
  record({ ...again, time: 0n, camera: { ...camera, azDeg: camera.azDeg + 75 } });
  const last = record(again);
  expect(last.choices).toEqual(first.choices);
  expect(last.bytes).toEqual(first.bytes);
  expect(last.rows.every((v, i) => v === first.rows[i])).toBe(true);
  expect(world.answer({ ...again, viewChanged: false }).result.edits.every(e => !e)).toBe(true);
}, 30000);

it('has the stars of an eye that turned on while the answer was made, and makes a galaxy ahead', () => {
  const { opened } = openAddress({ at: keyOf(HOME), seed: 1 });
  const params = { ...opened.params, qualityTier: 'laptop_32k' as const }, { scene } = opened.frames;
  const made = vi.spyOn(procedural, 'generateProceduralSplats'), world = new BareSelection();
  world.prepare(scene, params);
  const around = defaultCamera(640, 360), half = Math.PI / 360;
  const outside = (deg: number): CameraState => ({ ...around, zoom: 16 * around.zoom, azDeg: around.azDeg + deg });
  const inside = (deg: number): CameraState => ({ ...around, mode: 'fly', fovYDeg: 60, flyPos: [1, 0, .02],
    flyQuat: [Math.cos(deg * half), Math.cos(deg * half), Math.sin(deg * half), Math.sin(deg * half)].map(x => x * Math.SQRT1_2) as [number, number, number, number] });
  let first: BareRequest['params'] = params;
  const choose = (camera: CameraState, room: number) => {
    const { reading } = world.answer({ ...opened, params: first, epoch: 1, empty: false, camera, room, debug: { ...DEBUG }, time: SECOND, viewChanged: true }).result;
    first = undefined;
    expect(reading.faults).toEqual([]);
  };
  const sees = (camera: CameraState, at: number[]) => {
    const { origin, shift } = cameraFrame(camera), r = cameraRotationMatrix(camera), focal = cameraFocalPx(camera);
    const d = origin.map((x, k) => at[k]! - x);
    const [x, y, z] = [0, 3, 6].map(k => r[k]! * d[0]! + r[k + 1]! * d[1]! + r[k + 2]! * d[2]!) as [number, number, number];
    return Math.abs(x) * focal < (shift - z) * camera.width / 2 && Math.abs(y) * focal < (shift - z) * camera.height / 2;
  };
  /** The stars that this eye sees of those that were chosen. */
  const seen = (camera: CameraState) => {
    const { marks: { count, stride, words, floats }, spaces } = world.out, found = new Set<string>();
    for (let i = 0; i < count * stride; i += stride) {
      const at = Array.from(floats.subarray(i, i + 3));
      if (spaces[words[i + 7]!]!.frame.id === scene.id && sees(camera, at)) found.add(at.join('/'));
    }
    return found;
  };
  const lacking = (eye: (deg: number) => CameraState, deg: number, room: number) => {
    choose(eye(deg), 0);
    const whole = seen(eye(deg));
    choose(eye(0), room);
    const before = seen(eye(deg));
    const lost = [...whole].filter(p => !before.has(p)), wide = widened(eye(0), room);
    return { lost: lost.length, whole: whole.size, within: lost.filter(p => sees(wide, p.split('/').map(Number))).length };
  };
  // From inside, near stars are kept all round. From outside a list is cut at the edges of the view.
  expect(lacking(inside, 5, TURN_ROOM)).toMatchObject({ lost: 0, within: 0 });
  expect(lacking(outside, 2, TURN_ROOM)).toMatchObject({ lost: 0, within: 0 });
  expect(lacking(outside, 10, TURN_ROOM).within).toBe(0);
  const cut = lacking(outside, 2, 0);
  expect(cut.whole).toBeGreaterThan(1000);
  expect(cut.lost).toBeGreaterThan(0);
  expect(made).toHaveBeenCalledOnce();
  made.mockRestore();
}, 60000);

it('asks the crew for named ground patches once, nearest first, and takes their rows on the next frame', async () => {
  const frames = flightFrames(1), unitPc = PC_PER_KM / 1000;
  const system = childFrame(frames.scene, { kind: 'system', id: 'system', unitPc });
  const ground = childFrame(system, { kind: 'body', id: 'system/moon/ground', unitPc });
  const camera = defaultCamera(100, 100);
  camera.mode = 'fly';
  camera.flyPos = [0, 0, 0];
  camera.place = { at: at(ground, [0, 0, 2e6]), flyPos: camera.flyPos };
  const request: BareRequest = {
    address: 'home', time: SECOND, epoch: 1, empty: true, viewChanged: true, measure: true, debug: { ...DEBUG },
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
  const world = new BareSelection(new FlatBodies(() => {}, () => pageMaker(undefined, jobs)));
  const { reading } = world.answer(request).result;
  expect(reading.faults).toEqual([]);
  expect(reading.late).toHaveLength(6);
  expect(reading.late).toEqual(reading.choices.map(c => 'ground ' + c.address));
  expect(reading.choices[0]!.distanceM).toBeLessThan(reading.choices[1]!.distanceM);
  world.answer(request);
  while (jobs.count.made < 6) { crewDone.shift()?.(); await new Promise(resolve => setImmediate(resolve)); }
  expect(order).toEqual(reading.choices.map(c => Number(c.address.split('/')[3])));
  const next = world.answer(request).result;
  expect(next.patches).toBe(6);
  expect(next.reading.bytes).toBeGreaterThan(0);
  jobs.stop();
});

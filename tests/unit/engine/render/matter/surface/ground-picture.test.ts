import { HEADER } from '../../../../../../src/engine/render/matter/surface/soil';
import { mockGpuDevice } from '../../../../helpers/gpu';
import { surfaceOf } from '../../../../../../src/session/deep-field/dated-surface';
import { wholePart } from '../../../../helpers/whole-part';
import { picturesOf } from '../../../../../../src/session/plug/pictures';
import { worldFor } from '../../../../../../src/engine/run/fields/near';
import { answerJobs, type CrewPort } from '../../../../../../src/engine/run/jobs/crew';
import { stopWork, supplyWorkers } from '../../../../../../src/engine/run/jobs';
import { samplePatch } from '../../../../../../src/kinds/land/planet/land/ground/patch';
import { groundSamples } from '../../../../../../src/kinds/land/planet/land/page/samples';
import { FlatHost, FlatScene } from '../../../../../../src/engine/render/debug-picture/pass.gpu';
import { grid } from '../../../../../../src/engine/render/debug-picture/surface/sphere';
import { defaultCamera } from '../../../../../../src/engine/render/camera/flight/state';
import { makeDefaultObs } from '../../../../../../src/engine/render/camera/defaults';
import { makeFrame } from '../../../../../../src/engine/render/frame/world';
import { Lease } from '../../../../../../src/engine/render/gpu/lease.gpu';
import { GROUND_CELL_M } from '../../../../../../src/engine/render/matter/surface/ground';
import { PictureMatter } from '../../../../../../src/engine/render/matter/surface/binding.gpu';
import { depositJobs } from '../../../../../../src/engine/render/matter/surface/deposit-jobs';
import { flightFrames } from '../../../../../../src/universe/time/scene-frames';
import { steps } from '../../../../../../src/universe/time/clock';
import { expect, it, vi, afterEach } from 'vitest';
import { findPlace } from '../../../../../../src/app/measure/routes/places.dev';
import { patchMesh, SIDE } from '../../../../../../src/session/things/ground';
import { STORE, faceOf } from '../../../../../../src/core/math/geometry/cube';
import { add, cross, unit, scale, dot, len } from '../../../../../../src/core/math/vec';
import { plugs } from '../../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../../src/session/plug/faces';
import { placeKey } from '../../../../../../src/universe/address/place-key';
import { keyOf } from '../../../../../../src/universe/catalogue';
import { NONE } from '../../../../../../src/universe/common';
import { valueOf } from '../../../../names/value';
import { finishShaders } from './shader-ready';
import { attemptAsync } from '../../../../../../src/core/result';

const { seed, where, moment } = valueOf(findPlace('ground'));
const address = placeKey({ galaxy: keyOf(where.galaxy), star: where.star!.in, body: where.body });
const owner = plugs.find(p => p.id === 'surface')!;
const take = facesFor(plugs, { seed, how: NONE })(owner);
const direction: [number, number, number] = [1, 0, 0];

it('reads the seeded rocky ground through the picture plug and the same recipe through the verb', async () => {
  const opened = await take('picture');
  if (!opened.ok) return expect.fail(JSON.stringify(opened.error));
  const face = valueOf(opened);
  const picture = valueOf(await face.of({ address, moment }));
  const at = (cellM: number) => valueOf(picture.surface({ direction, cellM }));
  const fine = at(1), broad = at(10000);
  const ages = valueOf(await take('ages'));
  const radiusM = valueOf(await ages.of({ address, moment })).body!.radius;
  const tile = { face: 0, level: 0, i: 0, j: 0 };
  const pointsM = patchMesh(radiusM, tile, { midM: 32, height: new Float32Array(STORE * STORE * 2) });
  const page = { radiusM, pointsM, tile, names: ['basalt'], shares: new Float32Array((SIDE + 1) ** 2).fill(1) };
  const drawn = valueOf(picture.surface({ direction, cellM: 1 }, page));
  expect(drawn.stuffId).toBe('basalt');
  expect(drawn.heightM).toBeCloseTo(32);
  expect(picture.surface({ direction, cellM: 1 }, { ...page, shares: new Float32Array(0) }).ok).toBe(false);
  expect(fine.coveredM).toBeLessThan(broad.coveredM);
  expect(at(1)).toEqual(fine);
  expect(len(fine.normal)).toBeCloseTo(1);
  expect(dot(fine.normal, direction)).toBeGreaterThan(0);
  expect(picture.surface({ direction, cellM: 0 })).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  const read = await owner.verbs![0]!.answer({ args: ['1','0','0','1',address], flags: { why: 'true' }, address, seed, how: NONE, moment, take });
  expect(valueOf(read)).toMatchObject({ triangle: fine.triangle, groundFields: {
    shares: { [fine.stuffId]: fine.cause!.own }, wet: expect.any(Number), pebbles: expect.any(Number), water: expect.any(Number),
  } });
  expect(valueOf(read)).toMatchObject({ stuffId: fine.stuffId, recipe: { rough: fine.roughness }, why: { reason: expect.stringContaining(fine.stuffId) } });
});

it('lights the dated ground from its own sky and places the opposite side in shadow', async () => {
  const light = valueOf(await take('light'));
  const sky = valueOf(await light.of({ address, moment }));
  const bands = { channels: [[[.65, 1]], [[.55, 1]], [[.45, 1]]] as [number, number][][], z: 0 };
  const beam = (direction: [number, number, number]) => valueOf(sky.incident({ direction, cellM: 1 }, bands));
  const { sun } = beam(direction);
  const day = beam(sun), night = beam([-sun[0], -sun[1], -sun[2]]);
  expect(day.angularRadiusRad).toBeGreaterThan(0);
  expect(day.shadow).toBe(0);
  expect(day.directNmgy.every(n => n > 0)).toBe(true);
  expect(night.shadow).toBe(1);
  expect(beam(sun)).toEqual(day);
  expect(sky.incident({ direction, cellM: 1 }, { ...bands, channels: [] }).ok).toBe(false);
  const later = valueOf(await light.of({ address, moment: moment + steps(60) }));
  expect(valueOf(later.incident({ direction, cellM: 1 }, bands)).sun).not.toEqual(sun);
});

afterEach(() => { stopWork(); vi.unstubAllGlobals(); });

it('lights the selected ground page at low sun and holds its reading across the worker boundary', async () => {
  const { device, canvas, write } = mockGpuDevice();
  const run = answerJobs(depositJobs(() => take));
  supplyWorkers(() => {
    const port: CrewPort = {
      terminate() {},
      postMessage(call) {
        if (!('job' in call)) return;
        void attemptAsync(async () => {
          const { reply, move } = await run(structuredClone(call));
          return structuredClone(reply, { transfer: move });
        }, cause => ({ kind: 'worker-copy', cause } as const)).then(reply => {
          const data = reply.ok ? reply.value : { id: call.id, error: String(reply.error.cause) };
          port.onmessage?.(new MessageEvent('message', { data }));
        });
      },
    };
    return port;
  });
  const ages = valueOf(await take('ages')), light = valueOf(await take('light'));
  const dated = valueOf(await ages.of({ address, moment }));
  const { radiusM, land } = surfaceOf(dated.system!.system, dated.body!, 0n);
  const flat = valueOf(await FlatHost.create(device, canvas));
  flat.light.observe(makeDefaultObs());
  await flat.light.ready;
  const sky = valueOf(await light.of({ address, moment }));
  const { sun } = valueOf(sky.incident({ direction, cellM: 1 }, flat.light.bands));
  const up = unit(add(unit(cross(sun, direction)), scale(sun, .1)));
  const { face, u, v } = faceOf(up), level = 18;
  const tile = { face, level, i: Math.floor((u + 1) * 2 ** (level - 1)), j: Math.floor((v + 1) * 2 ** (level - 1)) };
  const key = placeKey({ galaxy: keyOf(where.galaxy), star: where.star!.in, body: where.body, ground: tile });
  expect(dot(up, sun)).toBeCloseTo(.1);
  const read = valueOf(await owner.verbs![0]!.answer({ args: [...up.map(String), '1', key],
    flags: { why: 'true' }, address, seed, how: NONE, moment, take }));
  expect(read).toMatchObject({ address: key, moment, illumination: { elevationRad: expect.any(Number), horizonRad: expect.any(Number), wavelengthUm: expect.any(Array), incident: {
    sun: expect.any(Array), angularRadiusRad: expect.any(Number), shadow: expect.any(Number),
    skyNmgy: expect.any(Array), directNmgy: expect.any(Array),
  } } });
  expect(structuredClone(read)).toEqual(read);
  const beam = (edge: number) => valueOf(sky.incident({ direction: up, cellM: 1, horizonSine: () => edge }, flat.light.bands));
  expect(beam(0).shadow).toBe(0);
  expect(beam(.5).shadow).toBe(1);
  beam(.5).skyNmgy.forEach((sky, i) => expect(sky / beam(0).skyNmgy[i]!).toBeCloseTo(1, 12));
  const patch = samplePatch(worldFor(land!, radiusM), tile, SIDE);
  const points = patchMesh(radiusM, tile, patch);
  const scene = new FlatScene(), frames = flightFrames(seed), camera = defaultCamera();
  const reading = structuredClone(makeFrame({ roots: ['ground'], levels: { ground: {
    here: () => [{ address: key, picturePage: () => groundSamples(land!, radiusM, tile, patch, points) }],
    size: () => ({ distanceM: 10, radiusM: 20, errorM: 1 }), children: () => [],
    flat: () => grid(scene, scene.space(frames.scene), points, SIDE, 0),
  } } }, { seed, address, camera, frames, time: moment }, { budget: 1, errorPx: 1 }, scene, true));
  expect(reading.made![0]!.address).toBe(key);
  expect(reading.made![0]!.page!.shares).toEqual(patch.shares);
  const part = picturesOf(plugs, { seed, how: NONE }).find(p => p.host === 'surface')!;
  flat.picture.add(await wholePart(await part.open(new Lease(device, 1, vi.fn()))));
  flat.matter = new PictureMatter(device);
  const frame = { reading, camera, frames, scene, force: false };
  const awake = new Promise<void>(resolve => { flat.onPicture = resolve; });
  flat.prepare(frame);
  flat.draw(frame);
  expect(reading.faults).toEqual([]);
  expect(flat.picture.waiting).toBe(true);
  await awake;
  await finishShaders(flat.picture, wake => { flat.onPicture = flat.onStir = wake; }, () => {
    flat.prepare(frame);
    flat.draw(frame);
    expect(reading.faults).toEqual([]);
  });
  expect(flat.picture.waiting).toBe(false);
  const packed = write.mock.calls.find(([b]) => b.label === 'Ground pages')![2] as ArrayBuffer;
  const rows = new Float32Array(packed, 4 * HEADER);
  const cells = new Int32Array(packed, 4 * HEADER);
  const lightRows = write.mock.calls.find(([b]) => b.label === 'Surface sunlight')![2] as Float32Array;
  const header = new Uint32Array(lightRows.buffer);
  const centre = scale(add(add(points[0]!, points[1]!), points[SIDE + 1]!), 1 / 3);
  for (let c = 0; c < 3; c++) {
    expect(Math.abs(rows[c]!)).toBeLessThan(GROUND_CELL_M);
    expect(cells[c + 4]! * GROUND_CELL_M + rows[c]!).toBeCloseTo(centre[c]!, 3);
  }
  expect(rows[3]).toBeCloseTo(len(centre) - radiusM, 2);
  expect(dot([rows[8]!, rows[9]!, rows[10]!], up)).toBeGreaterThan(0);
  expect(lightRows[(header[4]! + 2 * header[5]! + 1) * 4]).toBeGreaterThan(0);
  expect(lightRows[3]).toBeGreaterThan(0);
  expect(write.mock.calls.some(([b]) => b.label === 'Surface triangles')).toBe(false);
  // source: debug-picture/pass.gpu.ts, one frame after the last of a passing
  expect(flat.prepare(frame)).toBe(true);
  flat.draw(frame);
  write.mockClear();
  expect(flat.prepare(frame)).toBe(false);
  expect(write).not.toHaveBeenCalled();
  camera.width++;
  expect(flat.prepare(frame)).toBe(true);
  flat.draw(frame);
  expect(write.mock.calls.filter(([b]) => ['Ground pages', 'Surface sunlight', 'Surface triangles', 'Picture matter'].includes(b.label))).toHaveLength(0);
  expect(flat.replay(scene, {} as GPUTextureView, {} as GPUTextureView)).toEqual([{ name: 'surface', rows: SIDE * SIDE * 2 }]);
  flat.destroy();
});

it('integrates the seeded ocean world atmosphere from the ground to the eye', async () => {
  const ocean = valueOf(findPlace('planet'));
  const { where } = ocean;
  const asked = { address: placeKey({ galaxy: keyOf(where.galaxy), star: where.star!.in, body: where.body }), moment: ocean.moment };
  const ask = facesFor(plugs, { seed: ocean.seed, how: NONE })(owner);
  const dated = valueOf(await valueOf(await ask('ages')).of(asked));
  const sky = valueOf(await valueOf(await ask('light')).of(asked));
  const bands = { channels: [[[.65, 1]], [[.55, 1]], [[.45, 1]]] as [number, number][][], z: 0 };
  const { sun } = valueOf(sky.incident({ direction, cellM: 1 }, bands));
  const path = (heightM: number) => valueOf(sky.incident({ direction: sun, cellM: 1,
    eyeM: scale(sun, dated.body!.radius + heightM) }, bands)).path!;
  const near = path(1), far = path(1000);
  expect(far.transmission[1]).toBeLessThan(near.transmission[1]);
  expect(far.scatteredNmgySr[1]).toBeGreaterThan(near.scatteredNmgySr[1]);
});

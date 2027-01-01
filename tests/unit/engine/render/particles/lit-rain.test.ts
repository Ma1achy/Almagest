import { expect, it, vi } from 'vitest';
import { len, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { childFrame, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { parsecM } from '../../../../../src/core/physics/constants';
import { succeeded } from '../../../../../src/core/result';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { bandRadiance } from '../../../../../src/engine/render/light/planck-table';
import { ParticleFrameWriter } from '../../../../../src/engine/render/particles/frame';
import { glintOf } from '../../../../../src/engine/render/particles/glint';
import type { CloudColumn } from '../../../../../src/engine/render/volume/clouds/gives';
import { illuminate } from '../../../../../src/engine/render/volume/clouds/illumination';
import { cloudWorld } from '../../../../../src/kinds/land/weather/clouds';
import { steps } from '../../../../../src/universe/time/clock';
import { good, makeSource } from '../../simulate/particles/source';

const nothing = { waterKgM3: 0, iceShare: 0, extinctionPerKm: 0, dustOpticalDepth: 0, rainPerKm: 0, radiusUm: 0, refractiveIndex: 0, cover: 0 };
const columnUnder = (directNmgy: Vector3, skyNmgy: Vector3): CloudColumn => ({
  up: [0, 0, 1], surfaceM: 0, topM: 0, cellM: 10, boundariesM: [], sample: () => nothing,
  incident: () => succeeded({ sun: unit([1, 0, 1]), angularRadiusRad: 0.0047, shadow: 0, directNmgy, skyNmgy }),
});
const R_M = 6.371e6, now = steps(30), day = columnUnder([2e9, 2e9, 1.8e9], [2e8, 3e8, 4e8]);

it('sends from a drop the light that a drop of its size scatters toward the eye', () => {
  const radiusM = 1e-3, ray = unit([1, 0.2, 0]);
  const glint = good(glintOf(day, 2, ray, radiusM, visibleBands))!;
  const { sourceNmgySr } = good(illuminate(day, { ...nothing, radiusUm: 1e3, refractiveIndex: 1.333 }, 2, ray, visibleBands));
  for (const c of [0, 1, 2]) {
    const sent = Math.PI * (radiusM * glint.radiusShare) ** 2 * bandRadiance(visibleBands, c, glint.temperatureK);
    expect(sent / (Math.PI * radiusM ** 2 * sourceNmgySr[c]!)).toBeCloseTo(1, 1);
  }
  expect(good(glintOf(columnUnder([0, 0, 0], [0, 0, 0]), 2, ray, radiusM, visibleBands))).toBeUndefined();
});

it('spreads a falling drop along its way without gain of light', () => {
  const asks = [{ source: makeSource('rain', { peakRatePerS: 400 }), distanceToCameraM: 3 }], writer = new ParticleFrameWriter();
  const marks = new FlatScene(), drawn = good(writer.drawIntoScene(marks, 0, asks, now, 900, 4000));
  const out = new FlatScene(), lit = good(writer.lightIntoScene(out, 0, asks, now, 900, () => ({ temperatureK: 5800, radiusShare: 0.5 })));
  expect(lit.lit).toBe(drawn.marksDrawn);
  expect(lit.lit).toBeGreaterThan(20);
  expect(lit.points).toBeGreaterThan(5 * lit.lit);
  expect(out.marks.count).toBe(0);
  const { floats, stride, count } = out.spectra, across = marks.marks;
  let light = 0, wanted = 0;
  for (let i = 0; i < count; i++) light += floats[i * stride + 3]! ** 2;
  for (let i = 0; i < across.count; i++) wanted += (across.floats[i * across.stride + 11]! / 4) ** 2;
  expect(light / wanted).toBeCloseTo(1, 4);
});

it('draws the rain round the eye in the ordinary picture, by the light of its place', async () => {
  const own = childFrame(universeFrame(), { id: 'wet ground', kind: 'body', unitPc: 1 / parsecM }), up: Vector3 = [0, 0, 1];
  const source = { ...makeSource('rain', { peakRatePerS: 400 }), anchor: { direction: up, radiusM: R_M } };
  const at = vi.fn(() => succeeded({ sources: [source], gaps: [], settled: [] }));
  const faces: Record<string, object> = { clouds: { column: () => succeeded(day) }, particles: { at, sources: () => succeeded([source]) } };
  const world = cloudWorld({ take: async (name: string) => succeeded({ of: async () => succeeded(faces[name]) }), wake() {}, cause: () => 1 } as never);
  const place = { galaxy: '10/1/2/3/0', star: [4, 0, 0, 0, 1], body: 'A1' }, eyeM: Vector3 = [0, 0, R_M + 1.7];
  const body = { address: 'one', place, own, system: own, ring: false, distanceM: len(eyeM), sphere: { id: 'A1', radiusM: R_M, albedo: 0.3, gravity: 9.8 } };
  const eye = { at: { frame: own, cell: [0, 0, 0], offset: eyeM }, time: now, focalPx: 900 };
  const picture = (request: object) => {
    const ask = { request: { debug: {}, ...request } } as never, out = new FlatScene();
    world.begin!((ask as { request: never }).request);
    const level = world.levels(ask)['cloud-volumes'];
    for (const item of level?.here(body as never, eye as never) ?? []) level!.flat(item, eye as never, out, 1000, 1);
    return out;
  };
  await vi.waitFor(() => expect(picture({ picture: true, pictureBands: visibleBands }).spectra.count).toBeGreaterThan(100));
  expect(world.faults).toEqual([]);
  expect(at).toHaveBeenCalled();
  expect(picture({}).spectra.count).toBe(0);
  const above = at.mock.calls.length;
  Object.assign(body, { distanceM: 3 * R_M });
  Object.assign(eye.at, { offset: [0, 0, 3 * R_M] });
  expect(picture({ picture: true, pictureBands: visibleBands }).spectra.count).toBe(0);
  expect(at.mock.calls.length, 'from orbit nobody asks for drops').toBe(above);
});

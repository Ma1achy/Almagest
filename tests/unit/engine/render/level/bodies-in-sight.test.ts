import { expect, it } from 'vitest';
import { bodiesInSight } from '../../../../../src/engine/render/level/bodies-in-sight';
import { FramesNow } from '../../../../../src/engine/render/camera/flight/frames-now';
import { cameraFocalPx, defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { Hosts, type FlatFrame, type Host } from '../../../../../src/engine/render/frame/hosts';
import { giantHost } from '../../../../../src/kinds/land/planet/giants/globe/part';
import { sheetHost } from '../../../../../src/kinds/cosmos/ring/sheets/part';
import { airHost } from '../../../../../src/engine/render/volume/air/part';
import type { BodyScene, Sphere } from '../../../../../src/engine/simulate/worlds/scene';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';

const body = (more: object): Sphere => ({ id: 'one', position: [0, 0, 0], radiusM: 1, temperatureK: 100, ...more }) as Sphere;

it('has a body in sight while its ball or its ring is wider than a point', () => {
  const frames = flightFrames(1), camera = defaultCamera(320, 240), frame = frames.scene, { eye } = new FramesNow(camera, frames).in(frame.id)!;
  const reach = cameraFocalPx(camera), at = (px: number, more = {}) => bodiesInSight({ frame, time: 0n, detailed: 0, spheres: [body({ position: [eye[0] + reach, eye[1], eye[2]], radiusM: px, ...more })] } as unknown as BodyScene, camera, frames).length;
  expect([at(1), at(2), at(1, { ring: { inner: 2, outer: 3 } }), bodiesInSight(null, camera, frames).length]).toEqual([0, 1, 1, 0]);
});

it('expects the programs of a ringed giant from its body alone, and of no other matter', () => {
  const hosts = new Hosts<FlatFrame>();
  for (const host of [airHost(), giantHost(), sheetHost()] as Host<FlatFrame>[]) hosts.add(host);
  const ids = (bodies: readonly Sphere[]) => hosts.expectedBodies(bodies).map(parts => parts.map(({ id }) => id));
  expect(ids([body({ planet: { giant: true, pressure: 1e5 }, ring: { inner: 2, outer: 3 } })])).toEqual([['giants', 'ring-sheets']]);
  expect(ids([body({ planet: { pressure: 1e5 } })])).toEqual([['air']]);
  expect(ids([body({}), body({ planet: { pressure: 0 } })])).toEqual([[], []]);
});

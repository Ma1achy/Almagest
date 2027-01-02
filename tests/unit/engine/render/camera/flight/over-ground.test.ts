import { expect, it } from 'vitest';
import { convert } from '../../../../../../src/core/physics/frames/coordinates';
import { overGround } from '../../../../../../src/engine/render/camera/flight/over-ground';
import { cameraPlace, cameraViewKey, defaultCamera, type CameraState } from '../../../../../../src/engine/render/camera/flight/state';
import { systemFrames } from '../../../../../../src/engine/simulate/worlds/scene';
import { livingScene } from '../../../../../../src/kinds/land/planet/living/example';
import { MILKY_WAY_KPC_PER_UNIT } from '../../../../../../src/makers/cosmos/galaxy/catalogue/milky-way';
import { flightFrames } from '../../../../../../src/universe/time/scene-frames';

it('moves the eye of the picture straight up to the told height, and leaves the camera it was given where it is', () => {
  const scene = livingScene('wet'), frames = flightFrames(MILKY_WAY_KPC_PER_UNIT, systemFrames(scene)), { ground, radius } = frames.solid!.find(({ frame }) => frame.id.endsWith('/world'))!;
  const way = [.6, -.48, .64] as const, at = { frame: ground, cell: [0, 0, 0] as [number, number, number], offset: way.map(x => x * (radius + 69)) as [number, number, number] };
  const flyPos = [...convert(at, frames.scene).offset] as [number, number, number], camera: CameraState = { ...defaultCamera(640, 480), mode: 'fly', flyPos, flyQuat: [0, 0, 0, 1], place: { at, flyPos: [...flyPos] } };
  const key = cameraViewKey(camera), overM = (from: CameraState) => Math.hypot(...convert(cameraPlace(from, frames), ground).offset) - radius;
  const shown = overGround(camera, frames, [{ frame: ground.id, radiusM: radius, altitudeM: 117.7 }]), there = convert(cameraPlace(shown, frames), ground).offset;
  expect(overM(shown)).toBeCloseTo(117.7, 3);
  expect(there.map(x => x / Math.hypot(...there))).toEqual(way.map(x => expect.closeTo(x, 9)));
  expect(overM(camera)).toBeCloseTo(69, 3);
  expect(cameraViewKey(camera)).toBe(key);
  expect(overGround(camera, frames, [{ frame: ground.id, radiusM: radius, altitudeM: 60 }])).toBe(camera);
  expect(overGround(camera, frames)).toBe(camera);
});

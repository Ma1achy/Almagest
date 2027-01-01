import { expect, it } from 'vitest';
import { add, cross, dot, facing, qinv, scale, spin } from '../../../../../src/core/math/vec';
import { childFrame, convert, convertVector, positionAt, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { cameraRotationMatrix, defaultCamera, projectPoint3DToScreen, type CameraState } from '../../../../../src/engine/render/camera/flight/state';
import { stepFlyCamera } from '../../../../../src/engine/render/camera/flight/steering';
import { lockCameraOn } from '../../../../../src/engine/render/camera/flight/lens/lock';
import { cameraIn } from '../../../../../src/engine/render/camera/flight/view-axes';
import { BARE_SPHERE_BODY, evaluateHeadDirection, makeHeadScratch, updateListenerAxes } from '../../../../../src/engine/sound/mix/head.hot';
import { galacticDirection, SUN_POSITION, sunPose } from '../../../../../src/makers/cosmos/galaxy/catalogue/milky-way';
import { looked, facing as groundFacing } from '../../../../../src/ui/flight/travel';

const north = [0, 0, 1] as const, up = [1, 0, 0] as const;
const east = cross(north, up);
const groundCamera = (): CameraState => ({
  ...defaultCamera(800, 600), mode: 'fly', flyPos: [...up], nearClip: .001,
  flyQuat: qinv(facing([...north], scale(up, -1))),
});

it('projects east to the right when facing north, including after a frame change', () => {
  const camera = groundCamera(), target = add(add(up, north, 10), east);
  expect(projectPoint3DToScreen(camera, ...target)![0]).toBeGreaterThan(camera.width / 2);
  const scene = universeFrame(), ground = childFrame(scene, {
    id: 'ground', kind: 'body', unitPc: .1, rotation: [0, -1, 0, 1, 0, 0, 0, 0, 1],
  });
  const other = cameraIn(camera, { scene, known: [ground] }, ground);
  const at = convert(positionAt(scene, target), ground);
  const original = projectPoint3DToScreen(camera, ...target)!;
  const reframed = projectPoint3DToScreen(other, ...at.offset)!;
  expect(reframed[0]).toBeCloseTo(original[0], 8);
  expect(reframed[1]).toBeCloseTo(original[1], 8);
  const axes = cameraRotationMatrix(other);
  expect(dot(cross(convertVector(north, scene, ground), convertVector(up, scene, ground)),
    [axes[0]!, axes[1]!, axes[2]!])).toBeGreaterThan(0);
});

it('shows prograde rotation anticlockwise above the north pole and east to the right at sunrise', () => {
  const above = { ...defaultCamera(800, 600), orbitDistance: 4, inclDeg: 0, azDeg: 0, paDeg: 0 };
  const before = projectPoint3DToScreen(above, ...up)!;
  const after = projectPoint3DToScreen(above, ...spin([...up], [...north], .1))!;
  const x = above.width / 2, y = above.height / 2;
  expect((before[0] - x) * (after[1] - y) - (before[1] - y) * (after[0] - x)).toBeLessThan(0);

  const camera = groundCamera(), rising = add(add(up, north, 2), spin(east, [...north], -.1));
  const seen = projectPoint3DToScreen(camera, ...rising)!;
  expect(seen[0]).toBeGreaterThan(camera.width / 2);
  expect(seen[1]).toBeLessThan(camera.height / 2);
});

it('puts increasing Galactic longitude on the left with Galactic north up', () => {
  const camera = { ...defaultCamera(800, 600), ...sunPose(0, 0) };
  expect(projectPoint3DToScreen(camera, ...add(SUN_POSITION, galacticDirection(10, 0)))![0]).toBeLessThan(camera.width / 2);
  expect(projectPoint3DToScreen(camera, ...add(SUN_POSITION, galacticDirection(0, 10)))![1]).toBeLessThan(camera.height / 2);
});

it('hears the source on the same side as the picture', () => {
  const camera = groundCamera(), way = add(north, east), head = makeHeadScratch();
  const rows = cameraRotationMatrix(camera);
  updateListenerAxes([-rows[6]!, -rows[7]!, -rows[8]!], [-rows[3]!, -rows[4]!, -rows[5]!], 0, head.axes);
  evaluateHeadDirection(way, [2, 2], 2, BARE_SPHERE_BODY, { soundMps: 343 }, 48_000, 'stereo', head);
  const side = Math.sign(projectPoint3DToScreen(camera, ...add(up, way))![0] - camera.width / 2);
  expect(side).toBe(1);
  expect(Math.sign(head.bandRight[0]! - head.bandLeft[0]!)).toBe(side);
  expect(head.delayS[1]).toBeLessThan(head.delayS[0]!);
});

it.each([false, true])('turns a right drag towards the right in flight (free: %s)', freeZeroGFly => {
  const camera = { ...groundCamera(), freeZeroGFly };
  stepFlyCamera(camera, { forward: 0, right: 0, up: 0, roll: 0, yawDeltaRad: .1, pitchDeltaRad: 0 }, .016);
  const rows = cameraRotationMatrix(camera);
  expect(dot([-rows[6]!, -rows[7]!, -rows[8]!], east)).toBeGreaterThan(0);
});

it('turns a right drag towards the right on the ground', () => {
  const rows = looked(groundFacing([...north], [...up]), .1, 0, [...up], 1);
  expect(dot(scale(rows[2], -1), east)).toBeGreaterThan(0);
  expect(dot(rows[0], east)).toBeGreaterThan(0);
});

it('keeps east on the right when the lens is locked onto the north horizon', () => {
  const scene = universeFrame(), frames = { scene, known: [] };
  const camera = groundCamera();
  const target = positionAt(scene, add(up, north, 10));
  const locked = lockCameraOn(camera, frames, target);
  expect(locked.ok).toBe(true);
  if (locked.ok) expect(dot(locked.value.axes[0], east)).toBeGreaterThan(0);
});

import { expect, it } from 'vitest';
import { defaultCamera, type CameraState } from '../../../../../src/engine/render/camera/flight/state';
import { convertVector } from '../../../../../src/core/physics/frames/coordinates';
import { viewAxes } from '../../../../../src/engine/render/camera/flight/view-axes';
import { systemFrames, twoSuns } from '../../../../../src/engine/simulate/worlds/scene';
import { inFrame, standing } from '../../../../../src/core/physics/frames/stand';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { place } from '../../../../body/poses';

it('a thing stands upright, turned by its heading, and is not mirrored on the screen', () => {
  const scene = twoSuns(), frames = flightFrames(10, systemFrames(scene)), world = scene.spheres[2]!, ground = frames.solid![0]!.ground;
  const gUp = [0.6, 0, 0.8] as const, R = world.radiusM + 100;
  const eyeG = [gUp[0] * R, -20, gUp[2] * R] as [number, number, number], out = convertVector([0, 1, 0], ground, scene.frame), upS = convertVector([...gUp], ground, scene.frame), rel = convertVector(eyeG, ground, scene.frame), eye = rel.map((x, i) => x + world.position[i]!) as [number, number, number];
  const camera = { ...defaultCamera(640, 400), focalLength_mm: undefined, ...place(scene, 10, eye, out as never, upS as never, 40) } as CameraState;
  const up = [.36, .48, .8] as const, q = standing(up, .7), at = (v: [number, number, number]) => inFrame(q, v), a = inFrame(standing(up, 0), [1, 0, 0]);
  at([0, 0, 1]).forEach((x, i) => expect(x).toBeCloseTo(up[i]!, 12)); expect(at([1, 0, 0]).reduce((n, x, i) => n + x * a[i]!, 0)).toBeCloseTo(Math.cos(.7), 12); expect(Math.hypot(...q)).toBeCloseTo(1, 12);
  const [x, y, z] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(v => { const f = at(v as never), axes = viewAxes(camera, frames, ground); return axes.map(b => b[0]! * f[0] + b[1]! * f[1] + b[2]! * f[2]); }) as [number[], number[], number[]];
  expect(x[0]! * (y[1]! * z[2]! - y[2]! * z[1]!) - x[1]! * (y[0]! * z[2]! - y[2]! * z[0]!) + x[2]! * (y[0]! * z[1]! - y[1]! * z[0]!)).toBeCloseTo(-1, 6);
});

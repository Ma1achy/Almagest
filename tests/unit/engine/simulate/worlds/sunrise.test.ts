import { expect, it } from 'vitest';
import { dot, sub, unit } from '../../../../../src/core/math/vec';
import { convertVector } from '../../../../../src/core/physics/frames/coordinates';
import { eastOf } from '../../../../../src/core/physics/frames/stand';
import { dayOf } from '../../../../../src/engine/simulate/worlds/frame';
import { systemFrames, twoSuns, type Sphere } from '../../../../../src/engine/simulate/worlds/scene';
import { steps } from '../../../../../src/universe/time/clock';

it('sees the sun rise through the eastern horizon on a prograde world', () => {
  const scene = twoSuns(), sun = scene.spheres[0]!, planet = scene.spheres[2]!;
  const world: Sphere = { ...planet, spin: { pole: [0, 0, 1], periodS: planet.spin!.periodS } };
  const towardSun = unit(sub(sun.position, world.position));
  const up = unit([towardSun[1], -towardSun[0], 0]);
  const sky = (seconds: number) => {
    const { ground } = systemFrames({ ...scene, spheres: [sun, world], time: steps(seconds) }).solid[0]!;
    return convertVector(towardSun, scene.frame, ground);
  };
  expect(dot(sky(0), eastOf(up))).toBeCloseTo(1, 12);
  expect(dot(sky(-60), up)).toBeLessThan(0);
  expect(dot(sky(60), up)).toBeGreaterThan(0);
  expect(dayOf(scene, world, [sun]).spin).toBeGreaterThan(0);
});

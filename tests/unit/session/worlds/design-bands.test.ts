import { expect, it } from 'vitest';
import { convert } from '../../../../src/core/physics/frames/coordinates';
import { cross, dot, sub, unit, type Vector3 } from '../../../../src/core/math/vec';
import { turnedFrame } from '../../../../src/engine/simulate/worlds/scene';
import { joinedFaces } from '../../../../src/engine/render/volume/clouds/block';
import { starsOver } from '../../../../src/session/surface/sphere';
import { designNamed } from '../../../../src/session/worlds/design';
import { steps } from '../../../../src/universe/time/clock';

const design = designNamed('kind-w-europa-ridges')!, { scene } = design, giant = scene.spheres.find(({ id }) => id === 'behind')!;

it('lays the bands of Jupiter across the way to its moon and lights them from the sun of the scene', () => {
  const way = unit(sub(giant.position, scene.spheres.find(({ id }) => id === 'world')!.position)), { up, fwd } = scene.look!, pole = giant.spin!.pole as Vector3;
  expect(Math.abs(dot(way, pole))).toBeLessThan(0.06);
  expect(Math.abs(dot(unit(cross(fwd, up)), pole))).toBeLessThan(0.1);
  const moment = steps(3600), own = turnedFrame({ ...scene, time: moment }, giant), [sun] = starsOver(design, giant, moment);
  const there = convert({ frame: own, cell: [0, 0, 0], offset: sun!.positionM }, scene.frame).offset, at = scene.spheres.find(({ id }) => id === sun!.id)!.position;
  expect(Math.hypot(...sub(there, at)) / Math.hypot(...sub(at, giant.position))).toBeLessThan(1e-6);
});

it('knows which faces of a box of cloud touch another, of its own size or not', () => {
  const box = (x: number, y: number, z: number, edgeM: number) => ({ leastM: [x, y, z] as Vector3, sizeM: [edgeM, edgeM, edgeM] as Vector3 });
  const [large, beside, small] = joinedFaces([box(0, 0, 0, 8), box(8, 0, 0, 8), box(-4, 0, 0, 4)]);
  expect(large).toBe(0b001000);
  expect(beside).toBe(0b000001);
  expect(small).toBe(0b001000);
});

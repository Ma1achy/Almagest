import { expect, it } from 'vitest';
import { convert } from '../../../../src/core/physics/frames/coordinates';
import { cross, dot, sub, unit, type Vector3 } from '../../../../src/core/math/vec';
import { turnedFrame } from '../../../../src/engine/simulate/worlds/scene';
import { joinedFaces } from '../../../../src/engine/render/volume/clouds/block';
import { packCloudVolume, type CloudVolumeInput } from '../../../../src/engine/render/volume/clouds/records';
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

it('reads a wide box of cloud all over, out to its corners, and keeps clouds too small to see as an even sheet', () => {
  const radiusM = 7.15e7, edgeM = 2e7, asked: Vector3[] = [];
  const sheet = (cover: number) => ({ kind: 0, baseM: 5e3, topM: 15e3, extPerM: 1e-3, cover, cellWidthM: 4e4, lumpiness: 0.4, rolls: 0, iceShare: 0, holes: 0, dirSin: 1, dirCos: 0, seed: 1 } as const);
  const input = (cover: number): CloudVolumeInput => ({ east: [0, 1, 0], north: [0, 0, 1], up: [1, 0, 0], surfaceM: radiusM, leastM: [radiusM - edgeM / 2, -edgeM / 2, -edgeM / 2], sizeM: [edgeM, edgeM, edgeM],
    freezeM: 0, glaciationM: 0, minStepM: 1e5, lamps: [], clusters: [], puffs: [], sheets: [], sheetsAt: direction => { asked.push(direction); return [sheet(cover)]; } });
  const words = (cover: number) => new Uint32Array(packCloudVolume(input(cover)).extras![1]!.buffer.slice(0));
  const whole = words(1);
  expect(Math.max(...asked.map(([x, y]) => Math.abs(radiusM * Math.atan2(y, x))))).toBeGreaterThan(edgeM / 2);
  expect(new Set(asked.map(String)).size).toBe(256);
  const texels = new Set(Array.from({ length: 48 * 48 }, (_, i) => whole.subarray(8 * i, 8 * i + 4).join('/')));
  expect(texels.size, 'an even sheet has no pattern of its own').toBe(1);
  expect(words(0.3)[3]! & 255).toBeLessThan(whole[3]! & 255);
});

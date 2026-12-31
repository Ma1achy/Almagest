import { expect, it } from 'vitest';
import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import type { Vector3 } from '../../../../../src/core/math/vec';
import { hitsCode, marchCode } from '../../../../../src/kinds/cosmos/black-hole/picture/code';
import { sameSight } from '../../../../../src/engine/render/light/hit-grids';
import { eyeOf, windowOf } from '../../../../../src/kinds/cosmos/black-hole/picture/window';
import { reachRg, SHADOW_RG } from '../../../../../src/kinds/cosmos/black-hole/index';
import { designNamed } from '../../../../../src/session/worlds/design';

const AXES: Vector3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

it('stands the eye of a hole in its own units, where an axis that runs down the picture is not up', () => {
  const { eye, right, up, fwd } = eyeOf([0, 0, -50], AXES, 2);
  const plain = (v: Vector3) => v.map(x => x + 0);
  expect([eye, right, up, fwd].map(plain)).toEqual([[0, 0, 25], [1, 0, 0], [0, -1, 0], [0, 0, -1]]);
});

it('covers the whole disc, no more than the picture, and nothing behind the eye', () => {
  const seen = windowOf([0, 0, -100], 10, 200, 480, 270)!;
  expect(seen.w / 2).toBeGreaterThan(200 * 10 / Math.sqrt(100 ** 2 - 10 ** 2));
  expect(seen.x + seen.w / 2).toBeCloseTo(240, 0);
  expect(windowOf([0, 0, -11], 10, 200, 480, 270)).toEqual({ x: 0, y: 0, w: 480, h: 270 });
  expect(windowOf([0, 0, 100], 10, 200, 480, 270)).toBeUndefined();
});

it.each([false, true])('has every law of the march, with a falling stream %s', fed => {
  const march = marchCode(fed), made = [...march.matchAll(/\bfn\s+(\w+)/g)].map(match => match[1]!);
  expect(made.filter((name, i) => made.indexOf(name) !== i)).toEqual([]);
  expect(new WgslReflect(march).entry.compute.map(({ name }) => name)).toEqual(['bent']);
  expect(new WgslReflect(hitsCode()).entry.compute.map(({ name }) => name)).toEqual(['holeHits']);
});

it('sets the designed holes at the distance and height of their originals', () => {
  const { scene } = designNamed('hole-thin-5')!, sphere = scene.spheres[0]!, { eye, fov } = scene.look!, { disc, axes } = sphere.hole!;
  const awayRg = Math.hypot(...eye.map((x, i) => x - sphere.position[i]!)) / (sphere.radiusM / SHADOW_RG);
  const height = eye.reduce((sum, x, i) => sum + (x - sphere.position[i]!) * axes[6 + i]!, 0) / Math.hypot(...eye.map((x, i) => x - sphere.position[i]!));
  expect(awayRg).toBeCloseTo(60, 6);
  expect(Math.asin(height) * 180 / Math.PI).toBeCloseTo(5, 6);
  expect(fov).toBeCloseTo(28.1, 1);
  expect(reachRg(disc)).toBe(39);
});

it('keeps a drawn hole when only the rounding of its frame changes, and draws it anew when the eye moves', () => {
  const sight = { width: 480, height: 270, focalPx: 540, ways: [0, 0, -1], distancesM: [4e15] };
  expect(sameSight(sight, { ...sight, ways: [1e-9, 0, -1], distancesM: [4.00000001e15] })).toBe(true);
  expect(sameSight(sight, { ...sight, ways: [1e-3, 0, -1] })).toBe(false);
  expect(sameSight(sight, { ...sight, distancesM: [3.99e15] })).toBe(false);
  expect(sameSight(sight, { ...sight, width: 960 })).toBe(false);
});

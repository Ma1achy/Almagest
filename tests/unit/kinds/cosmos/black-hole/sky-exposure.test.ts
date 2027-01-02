import { expect, it } from 'vitest';
import type { Vector3 } from '../../../../../src/core/math/vec';
import type { Sight } from '../../../../../src/engine/render/picture/projection';
import { laidIn, meanLight, throughGas, whiteOf } from '../../../../../src/kinds/cosmos/black-hole/picture/sky-exposure';

const sight = { eye: [0, 0, 0], camera: (v: Vector3): Vector3 => v } as unknown as Sight, view = { width: 100, height: 60, focalPx: 80 };
const star = (x: number, z: number) => { const row = new Float32Array(12); row.set([x, 0, z, 0, 2, 2, 2, 0, 1, 0, 0, .1]); return [...row]; };
const batch = { count: 3, data: Float32Array.from([...star(1, 10), ...star(-2, 10), ...star(1, -10)]), hasOpaque: false, generalCandidates: 0 };

it('lays the stars in with their mean light 7.6 stops under middle grey, and leaves them alone where no disc shows', () => {
  const white = 1e6, sky = laidIn([batch], view, white, 1, 1, () => sight);
  expect(meanLight(sky, view, () => sight) / (.18 * 2 ** -7.6 * white)).toBeCloseTo(1, 4);
  expect(laidIn([batch], view, white, 0, 1, () => sight)[0]).toBe(batch);
  expect(laidIn([batch], view, 0, 1, 1, () => sight)[0]).toBe(batch);
});

it('takes white from the brightest hundredth of the disc', () => {
  const data = new Float32Array(4 * 1000);
  for (let i = 0; i < 1000; i++) data[4 * i + 1] = i < 985 ? 1 : 80;
  expect(whiteOf({ width: 100, height: 10, cell: 4, data })).toBe(10);
});

it('keeps the brightest stars within a single float, in their place and as bright', () => {
  const far = 5e19, giant = { ...batch, count: 1, data: Float32Array.from([0, 0, 1, 1e12, 1e31, 1e31, 1e31, 0, far, 0, 0, 1 / (4 * Math.PI)]) };
  const white = 1e6, [{ data }] = laidIn([giant], view, white, 1, 5e15, () => sight) as [typeof giant];
  expect([...data].every(Number.isFinite)).toBe(true);
  expect(data[8]).toBeGreaterThan(5e15);
  expect(data[3]! / data[8]! / (1e12 / far)).toBeCloseTo(1, 4);
  expect(meanLight([{ ...giant, data }], view, () => sight) / (.18 * 2 ** -7.6 * white)).toBeCloseTo(1, 4);
});

it('dims a star by the gas of its own cell, and leaves one before the gas or beside it alone', () => {
  const width = 25, height = 15, cell = 4, data = new Float32Array(4 * width * height).fill(-1);
  data[4 * (7 * width + 14) + 3] = .25;
  const placeOf = ([x, y, z]: Vector3) => [view.width / 2 + view.focalPx * x / z, view.height / 2 + view.focalPx * y / z] as const;
  const [out] = throughGas([batch], { width, height, cell, data }, placeOf, 5, () => sight) as [typeof batch], [near] = throughGas([batch], { width, height, cell, data }, placeOf, 50, () => sight) as [typeof batch];
  expect([out.data[4], out.data[16], near.data[4]]).toEqual([.5, 2, 2]);
});

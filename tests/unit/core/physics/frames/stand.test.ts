import { expect, it } from 'vitest';
import { turnBy, turnTo } from '../../../../../src/core/physics/frames/stand';
import type { Vector3 } from '../../../../../src/core/physics/matter/types';

it('stands at the south pole and applies yaw about the surface normal', () => {
  const south: Vector3 = [0, 0, -1];
  const turn = turnTo(south, Math.PI / 2);
  const up = turnBy(turn, [0, 0, 1]);
  const heading = turnBy(turn, [1, 0, 0]);
  expect(up[0]).toBeCloseTo(0, 14);
  expect(up[1]).toBeCloseTo(0, 14);
  expect(up[2]).toBeCloseTo(-1, 14);
  expect(heading[0]).toBeCloseTo(0, 14);
  expect(heading[1]).toBeCloseTo(-1, 14);
  expect(heading[2]).toBeCloseTo(0, 14);
});

it('retains the horizontal tilt when the vertical normal rounds to minus one', () => {
  const normal: Vector3 = [3e-9, 4e-9, -1];
  const turn = turnTo(normal, 0.7);
  const up = turnBy(turn, [0, 0, 1]);
  expect(Math.hypot(...turn)).toBeCloseTo(1, 14);
  for (const [i, value] of normal.entries()) expect(up[i]).toBeCloseTo(value, 14);
});

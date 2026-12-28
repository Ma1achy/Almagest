import { expect, it } from 'vitest';
import { qunit, slerp, type Quat } from '../../../../src/core/math/vec';
import { quatSlerp } from '../../../../src/core/physics/frames/rotation';
import { qSlerp } from '../../../../src/makers/shared/motion/det';

const start: Quat = [0, 0, 0, 1];

it('turns at constant angular velocity even within the former linear cutoff', () => {
  for (const interpolation of [slerp, quatSlerp, qSlerp]) {
    for (const angle of [Math.acos(.999975), Math.PI / 3]) {
      const end: Quat = [0, 0, -Math.sin(angle), -Math.cos(angle)];
      for (const t of [0, .2, .75, 1]) {
        const q = interpolation(start, end, t);
        expect(q[2]).toBeCloseTo(Math.sin(t * angle), 15);
        expect(q[3]).toBeCloseTo(Math.cos(t * angle), 15);
      }
    }
  }
});

it('clamps camera and motion, and lets the ride extrapolate', () => {
  const end: Quat = [0, 0, 1, 1];
  expect(qSlerp).toBe(quatSlerp);
  expect(qSlerp(start, end, -1)).toEqual(start);
  expect(quatSlerp(start, end, 2)).toEqual(qunit(end));
  expect(slerp(start, end, 2)[2]).toBeCloseTo(1, 15);
  expect(qunit([0, 0, 0, 0])).toEqual(start);
  expect(slerp([0, 0, 0, 1e-300], [0, 0, 1e300, 0], .5)).toEqual(qunit(end));
});

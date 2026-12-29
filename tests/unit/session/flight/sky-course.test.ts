import { expect, it } from 'vitest';
import { cross, dot, ease, len } from '../../../../src/core/math/vec';
import { gone } from '../../../../src/journey/telling/gone';
import { PLAIN, stepVoyage, type Voyage } from '../../../../src/session/sky/motion';

it('samples the sky camera course with the shared easing law and an orthonormal gaze', () => {
  const course: Voyage = {
    from: { cell: [0, 0, 0], offset: [0, 0, 0] }, to: { cell: [10, 0, 0], offset: [0, 0, 0] },
    near: 1, stop: 1, rows: PLAIN, u: 0, seconds: 1, key: 'test',
  };
  const flight = stepVoyage(course, .3);
  expect(flight.deltaMpc).toEqual([gone(ease(.3), 9, 1, 1), 0, 0]);
  const [right, down, back] = flight.rows;
  expect(len(right)).toBeCloseTo(1, 12);
  expect(dot(right, down)).toBeCloseTo(0, 12);
  expect(cross(right, down)).toEqual(back);
});

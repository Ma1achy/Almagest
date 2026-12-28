import { expect, it } from 'vitest';
import * as det from '../../../../src/core/math/det';
import * as climate from '../../../../src/makers/land/climate/math';
import * as relief from '../../../../src/makers/land/terrain/relief/det';
import * as body from '../../../../src/makers/life/alien/body-plans/num';
import * as clock from '../../../../src/makers/life/alien/machines/clock';
import * as motion from '../../../../src/makers/shared/motion/det';
import * as life from '../../../../src/makers/life/star-life/random';

it('uses one range reduction through underflow and overflow', () => {
  for (const exp of [climate.exp, relief.dexp, body.exp, clock.exp, life.expExact, motion.dexp]) {
    expect(exp).toBe(det.exp);
    // source: binary64 results of core/math/det.ts at a54ddca00.
    expect([-745, -90, 1, 12.4, 709.5].map(exp)).toEqual([
      Number.MIN_VALUE, 8.194012623990515e-40, 2.7182818284590455, 242801.6174983236, 1.3549863193146328e308,
    ]);
    expect(Math.abs(exp(1) - Math.E)).toBeLessThanOrEqual(2 * Number.EPSILON);
  }
  for (const pow of [climate.pow, body.pow, clock.pow, relief.dpow]) {
    expect(pow(-1, .5)).toBe(0);
    expect(pow(1.5, .5)).toBeCloseTo(Math.sqrt(1.5), 15);
  }
});

it('keeps inverse trig endpoints and tiny hyperbolic arguments', () => {
  expect(climate.asin(1.01)).toBe(Math.PI / 2);
  expect(motion.dacos(-1.01)).toBe(Math.PI);
  for (const atan2 of [motion.datan2, climate.atan2, clock.atan2]) {
    expect(atan2(1, 1)).toBe(Math.PI / 4);
    expect(atan2(-0, -1)).toBe(-Math.PI);
  }
  for (const x of [0, -0, 1e-25, -.25, 1, 710, -Infinity]) {
    expect(Math.abs(motion.dtanh(x) - Math.tanh(x))).toBeLessThanOrEqual(Number.EPSILON * Math.abs(Math.tanh(x)));
  }
});

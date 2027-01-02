import { expect, it } from 'vitest';
import { hermiteWeightF32, risingRamp, smoothstep01 } from '../../../../src/core/math/smooth';
import { smoothStep as settlement } from '../../../../src/makers/built/settlements/units';
import { smoothStep as mind } from '../../../../src/makers/life/minds/math';
import { smoothStep as motion } from '../../../../src/makers/shared/motion/det';
import { smoothStep as star } from '../../../../src/makers/life/star-life/random';
import { smooth as terrain } from '../../../../src/makers/land/terrain/noise';
import { smooth as surface } from '../../../../src/makers/land/surfaces/core';

it('shares the signed cubic and treats a zero span as a step at the edge', () => {
  for (const ramp of [settlement, mind, motion, star, terrain, surface]) {
    expect(ramp).toBe(smoothstep01);
    expect([4, 5, 6].map(x => ramp(5, 5, x))).toEqual([0, 1, 1]);
    for (const [a, b] of [[4, 2], [8, 3], [3, .5], [.012, -.012], [0, 1e-9], [0, 1]] as const) {
      expect([-1, 0, .25, .5, .75, 1, 2].map(t => ramp(a, b, a + t * (b - a))))
        .toEqual([0, 0, .15625, .5, expect.closeTo(.84375, 14), 1, 1]);
    }
  }
});

it('preserves the sharp rising transitions of the galaxy shape law', () => {
  for (const [start, end] of [[9.4, 8], [10, 8.4], [-.7, -1.4]] as const) {
    expect(risingRamp(start, end, (start + end) / 2)).toBe(0);
    expect(risingRamp(start, end, start)).toBe(0);
    expect(risingRamp(start, end, start + 5e-7)).toBeCloseTo(.5, 8);
    expect(risingRamp(start, end, start + 2e-6)).toBe(1);
  }
});

it('rounds each operation of the single-precision noise weight', () => {
  expect(hermiteWeightF32(Math.fround(.106))).toBe(0.031325969845056534);
  expect(hermiteWeightF32(Math.fround(.9))).toBe(0.9719999432563782);
});

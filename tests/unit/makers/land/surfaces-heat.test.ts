import { expect, it } from 'vitest';
import { planckUm } from '../../../../src/core/physics/light/planck';
import { crackedT, crustT } from '../../../../src/makers/land/surfaces/heat';

it('lights cold crust by the little fresh melt in its cracks', () => {
  const melt = crustT(10 ** -3.3, 506), glow = crackedT(506, 0.01);
  expect(crackedT(506, 0)).toBe(506);
  expect(planckUm(0.62, glow) / planckUm(0.62, melt)).toBeCloseTo(0.01, 4);
  expect(glow, 'the fault this mends: the crust alone sends no light that an eye sees').toBeGreaterThan(650);
  expect(crackedT(506, 1)).toBeCloseTo(melt, 0);
});

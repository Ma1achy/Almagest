import { expect, it } from 'vitest';
import { VENT_CELLS, VENT_ROW, ventsAtScale, ventsNear } from '../../../../../../src/makers/land/planet-sites/living/crust';

it('orders the vents once per occupied cell and keeps the size cut local to the scale', () => {
  const start = new Uint32Array(6 * VENT_CELLS ** 2 + 1).fill(3, 1);
  const vents = new Float32Array(3 * VENT_ROW);
  for (let i = 0; i < 3; i++) {
    vents[i * VENT_ROW + 3] = i;
    vents[i * VENT_ROW + 6] = 100 * (i + 1);
  }
  const index = { start, near: Uint32Array.of(0, 1, 2), vents };
  const lookup = ventsAtScale(index, 100);
  const here = lookup([1, -1, -1]);
  expect(here).toEqual([2, 1]);
  expect(here).toEqual(ventsNear(index, [[1, -1, -1]], 100));
  expect(lookup([1, -0.999, -0.999])).toBe(here);
  expect(lookup([-1, 0, 0])).toEqual([]);
  expect(ventsAtScale(index, 10)([1, -1, -1])).toEqual([2, 1, 0]);
});

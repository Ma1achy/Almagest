import { expect, it } from 'vitest';
import { pointGapSquaredM2 } from '../../../../../src/engine/simulate/solid/ground/triangles';

it('uses the same triangle coordinates to find the interior projection and the plane distance', () => {
  let reads = 0;
  const triangle = new Proxy([0, 0, 2, 2, 0, 2, 0, 2, 2], {
    get(values, key) {
      if (typeof key === 'string' && /^\d+$/.test(key)) reads++;
      return Reflect.get(values, key);
    },
  });
  expect(pointGapSquaredM2(triangle, 0, [.5, .5, 5])).toBe(9);
  expect(reads, 'Use the edges already read for the closest point').toBe(9);
});

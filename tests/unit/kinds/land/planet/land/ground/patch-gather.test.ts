import { expect, it } from 'vitest';
import { CELLS } from '../../../../../../../src/core/math/geometry/cube';
import { gatherFor, sheet, world, type Sheet } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';

it('gathers craters once for the small sheets of a patch, and each stays as it is by itself', () => {
  const land = { seed: 4, gravity: 3.71, oldestGyr: 3.85 }, radiusM = 3.3895e6;
  const alone = world(land, radiusM), shared = world(land, radiusM);
  let rough = 0;
  for (const [face, level, i, j] of [[0, 1, 1, 0], [1, 4, 9, 3], [2, 7, 70, 31], [3, 10, 500, 700], [4, 13, 4100, 1200], [5, 16, 30000, 41000]] as const) {
    const all: Sheet[][] = [alone, shared].map(w => {
      if (w === shared) gatherFor(w, face, level, i * CELLS - 1, j * CELLS - 1, CELLS + 2);
      return Array.from({ length: 25 }, (_, n) => sheet(w, face, level, i * CELLS + n % 5 * CELLS / 4 - 1, j * CELLS + Math.floor(n / 5) * CELLS / 4 - 1, 3, 3));
    });
    expect(all[1]).toEqual(all[0]);
    rough += all[0]!.filter(s => s.fresh.some(x => x > 0) || s.rubble.some(x => x > 0)).length;
  }
  expect(rough).toBeGreaterThan(10);
});

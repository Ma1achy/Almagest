import { BlockCover } from '../../../../../src/makers/land/surfaces/relief/regolith';
import { expect, it } from 'vitest';

it('returns the same finite soil depth on a cold and a warm read', () => {
  const cover = new BlockCover().start(.009321);
  cover.flood(.002341, .37);
  const first = cover.soilM;
  expect(first).toBeGreaterThan(0);
  expect(cover.soilM).toBe(first);
});

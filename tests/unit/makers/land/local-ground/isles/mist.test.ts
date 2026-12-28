import { expect, it } from 'vitest';
import { HOLM, isles } from '../../../../../../src/makers/land/local-ground/isles/index';
import { fallsOf, puffsOf } from '../../../../../../src/makers/land/local-ground/isles/growth';

const big = isles(HOLM, -6000, -6000, 6000, 6000, 12)[0]!, falls = fallsOf(HOLM, big, [2, 1]), puffs = puffsOf(big, 9, [2, 1]);

it('a large piece has five falls from its rim and cloud round it, a splinter neither', () => {
  expect(falls.length).toBe(5); expect(puffs.length).toBe(13);
  for (const f of falls) if (f.is === 'fall') { expect(f.at[2]).toBeGreaterThan(200); expect(f.high).toBeLessThan(f.at[2]); expect(Math.hypot(...f.out)).toBeCloseTo(1, 6); }
  expect(puffsOf({ ...big, R: 20 }, 9, [2, 1])).toEqual([]);
});

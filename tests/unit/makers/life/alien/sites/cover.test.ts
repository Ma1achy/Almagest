import { expect, it } from 'vitest';
import { stemCover } from '../../../../../../src/makers/life/alien/earth/cover';

it('considers cover and clearance across cell boundaries without visiting the rest of the wood', () => {
  let reads = 0;
  const tree = (x: number, y: number, R: number, bush = false) => ({
    get x() { reads++; return x; }, y, R, bush, S: { D: 1 },
  });
  const cover = stemCover([tree(0, 0, 2), tree(-8, -8, 2), tree(100, 100, 4, true), tree(-500, 300, 1)], 2);
  reads = 0;
  expect(cover(-4, -4)).toBe(0.6);
  expect(reads, 'Use only nearby stems for each fit').toBeLessThan(4);
  expect(cover(-0.1, -0.1)).toBeUndefined();
  expect(cover(-8, -5)).toBe(0.3);
  expect(cover(104, 100)).toBeUndefined();
  expect(cover(110, 100)).toBe(0);
  expect(stemCover([tree(0, 0, 1)], 20)(18, 0)).toBeUndefined();
  expect(stemCover([], 20)(18, 0)).toBe(0);
});

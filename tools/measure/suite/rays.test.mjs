import { expect, it } from 'vitest';
import { rockDistances } from './rays.mjs';

it('uses every ray once for the site median and mismatch rate across runners', () => {
  const east = { indices: [0, 2], off: [0.2, 0.3], part: 0 };
  const west = { indices: [1, 3, 4, 5, 6, 7, 8, 9, 10], off: [0.01, 0.05, 0.09, 0.1], part: 1 };
  expect(rockDistances([east, west], 11, true).value).toEqual({ count: 11, hits: 6, medianM: 0.1, p90M: 0.3, part: 1 });
  expect(rockDistances([west], 11, true).error.kind).toBe('rays');
  expect(rockDistances([east, east], 11, false).error.kind).toBe('rays');
  expect(rockDistances([east, { ...west, off: [0.1, 0.15] }], 11, true).error.kind).toBe('distance');
  expect(rockDistances([{ indices: [0], off: [], part: 1 }], 10, false).error.kind).toBe('different');
});

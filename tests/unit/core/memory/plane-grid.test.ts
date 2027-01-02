import { expect, it } from 'vitest';
import { PlaneGrid } from '../../../../src/core/memory/plane-grid';

it('reads the nodes that have a share in a place and no others, and each of them once', () => {
  const read: string[] = [], grid = new PlaneGrid(10, (i, j) => { read.push(`${i} ${j}`); return 100 * i + j; });
  expect(grid.at(30, -20)).toBe(298);
  expect(read).toEqual(['3 -2']);
  expect(grid.at(35, -20)).toBe(348);
  expect(read).toEqual(['3 -2', '4 -2']);
  expect(grid.at(35, -15)).toBe(348.5);
  expect(read).toHaveLength(4);
  expect(grid.at(32, -19)).toBeCloseTo(318.1, 9);
  expect(read).toHaveLength(4);
});

import { Neighbours } from '../../../../../src/makers/land/terrain/landforms/erosion/neighbours';
import { expect, it, vi } from 'vitest';
import { Hoodoos } from '../../../../../src/makers/land/terrain/landforms/erosion/towers';

it('reads the ground once per hoodoo column and evicts towers beyond the neighbouring cells', () => {
  const rock = new Hoodoos(3), height = vi.spyOn(rock, 'height');
  const column = () => Array.from({ length: 16 }, (_, i) => rock.solid(0, 315, 2 + i * 5, 0.01));
  const values = column();
  const count = (fp: number) => height.mock.calls.filter(([, , footprint]) => footprint === fp).length;
  expect(count(3), 'Use the same ground for all heights of a column').toBe(1);
  const towers = count(4);
  expect(towers).toBeGreaterThan(0);
  rock.solid(-30 * rock.S, 315, 3, 0.01);
  height.mockClear();
  expect(column()).toStrictEqual(values);
  expect(count(4), 'Only retain the three rows and columns under the current sample').toBe(towers);
  const fresh = new Hoodoos(3);
  fresh.s = rock.s = 19;
  expect(column()).toStrictEqual(Array.from({ length: 16 }, (_, i) => fresh.solid(0, 315, 2 + i * 5, 0.01)));
});

it('distinguishes distant cells with the same packed key and each seed and spacing', () => {
  const grid = new Neighbours((i, j, seed, spacingM) => ({ i, j, seed, spacingM }));
  const home = grid.at(0, 0, 1, 2);
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) grid.at(i, j, 1, 2);
  expect(grid.at(0, 0, 1, 2)).toBe(home);
  expect(grid.at(10000, -1, 1, 2)).toMatchObject({ i: 10000, j: -1 });
  expect(grid.at(0, 0, 2, 2).seed).toBe(2);
  expect(grid.at(0, 0, 2, 3).spacingM).toBe(3);
});

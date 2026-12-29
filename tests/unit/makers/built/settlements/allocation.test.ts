import { expect, it } from 'vitest';
import { allocatePopulation } from '../../../../../src/makers/built/settlements/siting/allocation';

it('respects each food capacity while giving the remaining population to other sites in proportion to weight', () => {
  expect(allocatePopulation([2, 40, 40], [10, 3, 1], 38)).toEqual([2, 27, 9]);
  expect(allocatePopulation([2, 40, 40], [10, 3, 1], 100)).toEqual([2, 40, 40]);
  expect(allocatePopulation([0, 40, 40], [10, 1, 1], 3)).toEqual([0, 2, 1]);
});

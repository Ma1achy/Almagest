import { expect, it } from 'vitest';
import { COPY_BYTES, CopyBudget, MOST_A_PICTURE_BYTES, partsIn } from '../../../../../src/engine/render/memory/room';

it('gives a picture that stands long the parts of those it takes the place of, up to a bound', () => {
  expect([0, 16, 34, 70, 800, Infinity].map(partsIn)).toEqual([1, 1, 2, 4, 4, 4]);
  expect([0, 34, 800, 2000].map(ms => new CopyBudget(ms).leftBytes / COPY_BYTES)).toEqual([1, 34 * 60 / 1000, 8, MOST_A_PICTURE_BYTES / COPY_BYTES]);
});

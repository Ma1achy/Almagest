import { expect, it } from 'vitest';
import { vtCellSize } from '../../../../src/universe/web/lattice';
import { DEAD, placeOf, starPlace, starSeed, wordOf, type StarPlace } from '../../../../src/universe/address/index';

it('finds a companion by word and by system seed across a cell corner', () => {
  const pair: StarPlace = [8, 71, 18, 0, 1517];
  const at = [72.01, 17.99, -0.001].map(x => Math.fround(x * vtCellSize(pair[0])));
  expect(starPlace(wordOf(pair), at)).toEqual(pair);
  expect(placeOf(1, starSeed(1, pair), at)).toEqual(pair);
  const primary: StarPlace = [8, 71, 18, 0, 17];
  expect(starPlace(wordOf(primary), at)).not.toEqual(primary);
  expect(placeOf(1, starSeed(1, primary), at)).toBeNull();
});

it('keeps the limits on the separation and level of a pair', () => {
  for (const [level, x, z] of [[8, 1.04, 0.5], [8, 1.01, -0.005], [7, 1.01, 0.5]] as const) {
    const pair: StarPlace = [level, 0, 0, 0, 1500];
    const at = [x, 0.5, z].map(v => Math.fround(v * vtCellSize(level)));
    expect(starPlace(wordOf(pair), at)).not.toEqual(pair);
  }
});

it('recovers the remnant associated with a companion at its own position in the birth cell', () => {
  const remnant: StarPlace = [8, -2, 1, 0, DEAD + 1517];
  const at = [-1.5, 1.5, 0.5].map(x => x * vtCellSize(remnant[0]));
  expect(placeOf(1, starSeed(1, remnant), at)).toEqual(remnant);
});

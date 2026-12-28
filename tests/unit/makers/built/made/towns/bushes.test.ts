import { expect, it } from 'vitest';
import { BUSHES } from '../../../../../../src/makers/life/flora/growth/species';
import type { Stem } from '../../../../../../src/makers/life/flora/places/place';
import { Stage } from '../../../../../../src/makers/built/made/settlements/stage';
import { village, VIEWS } from '../../../../../../src/makers/built/made/settlements/views';
import { grown } from '../../../../../../src/makers/built/made/townscapes/towns';

it('grows wild hazel in the hedges around the bay village', () => {
  const town = grown('air1900');
  const stage = new Stage(town, VIEWS.air1900!.year);
  const stems: Stem[] = [];
  stage['hedges'](stems, [...village(town, 1).at, 0], () => true, 500, 500);
  expect(stems.some(s => s.bush && s.S === BUSHES.hazel)).toBe(true);
});

it('grows elder from the bush catalogue in city gardens', () => {
  const town = grown('city');
  const stage = new Stage(town, VIEWS.city!.year);
  const stems: Stem[] = [];
  stage['gardens'](stems, [...town.W.chief.at, 0], () => true, 500);
  expect(stems.some(s => s.bush && s.S === BUSHES.elder)).toBe(true);
});

it('names a missing garden plant instead of growing an apple tree', () => {
  const town = grown('city');
  const stage = new Stage(town, VIEWS.city!.year);
  const elder = BUSHES.elder!;
  try {
    delete BUSHES.elder;
    expect(() => stage['gardens']([], [...town.W.chief.at, 0], () => true, 500))
      .toThrow('Broken promise: no garden plant elder');
  } finally {
    BUSHES.elder = elder;
  }
});

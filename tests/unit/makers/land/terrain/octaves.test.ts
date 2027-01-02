import { expect, it } from 'vitest';
import { record } from '../../../../../src/core/tape/record.dev';
import * as surface from '../../../../../src/makers/land/surfaces/core';
import { Rand, fbm, lost, NOISE_G2 } from '../../../../../src/makers/land/terrain/noise';

it('records the same stream through either entry point and honours skipped draws', () => {
  expect(surface.Rand).toBe(Rand);
  const rng = new surface.Rand(0);
  const { made } = record(() => rng.u(), new Map([['rand#0', .75]]));
  expect(made).toBe(.75);
  const other = new Rand(0);
  other.skip(1);
  expect(rng.u()).toBe(other.u());
});

it('charges hidden slopes to one accumulator, including every octave at H = 1', () => {
  expect(surface.lost).toBe(lost);
  lost.v = 0;
  expect(surface.fbm([1, 2, 3], 8, 8, 1, 8, 11, 1)).toBe(0);
  expect(lost.v).toBeCloseTo(4 * NOISE_G2, 13);
  expect(fbm([1, 2, 3], 8, 8, 1, 8, 11, 1)).toBe(0);
  expect(lost.v).toBeCloseTo(8 * NOISE_G2, 13);
  lost.v = 0;
});

it('retains each coordinate rounding order', () => {
  // source: first seed-zero direction and heights at f7f9b7804.
  const direction: [number, number, number] = [-.8527130194842267, -.1175421672772925, .5089836395345628];
  expect(fbm(direction, 1.1, .9, .7, 0, 0, .01)).toBe(.0638219216872258);
  expect(surface.fbm(direction, 1.1, .9, .7, 0, 0)).toBe(.063821921687225);
});

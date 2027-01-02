import { expect, it } from 'vitest';
import { livingSheet } from '../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { WORLDS } from '../../../../../../src/makers/land/planet-sites/living/record';

it('drains signed folds without turning the zero crossings of the longest wave into dry divides', () => {
  const ground = { planet: WORLDS.wet, radiusM: 6371000, globe: { shore: 0 } };
  const { crest } = livingSheet(ground, 0, 7, 7800, 3430, 256, 256);
  const power = crest.reduce((sum, x) => sum + x * x, 0) / crest.length;
  const skew = crest.reduce((sum, x) => sum + x ** 3, 0) / crest.length;
  expect(power).toBeGreaterThan(0.8);
  expect(power).toBeLessThan(1.2);
  expect(Math.abs(skew)).toBeLessThan(0.2);
});

import { expect, it } from 'vitest';
import { CREST_MEAN, CREST_VARIANCE, NOISE_VARIANCE, fbm, hidden, noise, ridges } from '../../../../../src/makers/land/terrain/noise';

it('holds the measured mean and variance of noise and of the crest that ridges lays', () => {
  let s1 = 0, s2 = 0, r1 = 0, r2 = 0;
  const count = 200000;
  for (let k = 0; k < count; k++) {
    const n = noise((k * 0.7548776662) % 97.3, (k * 0.569840291) % 89.1, (k * 0.3176) % 83.7, 1 + (k % 7) * 131), crest = 0.8 - Math.sqrt(n * n + 0.01);
    s1 += n; s2 += n * n; r1 += crest; r2 += crest * crest;
  }
  expect(s2 / count - (s1 / count) ** 2).toBeCloseTo(NOISE_VARIANCE, 2);
  expect(r1 / count).toBeCloseTo(CREST_MEAN, 2);
  expect(r2 / count - (r1 / count) ** 2).toBeCloseTo(CREST_VARIANCE, 2);
});

it('tells the relief a texel does not show, all of it when it is wider than every wave and none when it is finer than all', () => {
  const heightsOf = (texel: number, make: (texel: number) => number) => { hidden.meanM = 0; hidden.varianceM2 = 0; make(texel); return { ...hidden }; };
  const rolling = (texel: number) => fbm([1.2e5, 3.4e4, -2.2e5], 21000, 300, 0.8, texel, 640, 90);
  const a = [0, 1, 2, 3, 4, 5, 6, 7].map(o => 300 * 2 ** (-0.8 * o)).filter((_, o) => 21000 / 2 ** o >= 90);
  expect(heightsOf(1e7, rolling).varianceM2).toBeCloseTo(NOISE_VARIANCE * a.reduce((sum, x) => sum + x * x, 0), 3);
  expect(heightsOf(1, rolling).varianceM2).toBe(0);
  const folds = (texel: number) => ridges([1.2e5, 3.4e4, -2.2e5], 34000, 1800, 0.79, texel, 600, 14);
  const wide = heightsOf(12000, folds), narrow = heightsOf(700, folds);
  expect(wide.varianceM2).toBeGreaterThan(4 * narrow.varianceM2);
  expect(heightsOf(0.5, folds).varianceM2).toBe(0);
  expect(Math.sign(wide.meanM)).toBe(Math.sign(CREST_MEAN));
});

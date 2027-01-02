import { expect, it } from 'vitest';
import { world, type Land } from '../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { livingSheet } from '../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { growing, grows } from '../../../../../../src/makers/land/planet-sites/living/ground/growing';
import { steep } from '../../../../../../src/makers/land/planet-sites/land/ground/tangent';
import { WORLDS } from '../../../../../../src/makers/land/planet-sites/living/record';
import { direction, nodeAt, texelM } from '../../../../../../src/core/math/geometry/cube';

const P = WORLDS.wet, R = 6.2e6, w = world({ planet: P, seed: P.seed, gravity: P.gravity, oldestGyr: 4 } as Land, R), living = w.living!;
const meanSpread = (level: number) => {
  const wide = 2 ** (level - 4), s = livingSheet(living, 2, level, 7 * 64 * wide, 9 * 64 * wide, 48, 1);
  return s.spreadM!.reduce((sum, x) => sum + x, 0) / s.spreadM!.length;
};

it('keeps under each texel the spread of the relief that it does not show, wide where its texels are wide and none where they are fine', () => {
  const coarse = meanSpread(4), middle = meanSpread(8), fine = meanSpread(16);
  expect(coarse).toBeGreaterThan(2 * middle);
  expect(middle).toBeGreaterThan(fine);
  expect(fine).toBeLessThan(1);
});

it('lays snow on a texel by its share of the colder ground hidden under it, where its middle is warmer than snow lies', () => {
  const level = 4, texel = texelM(R, level), Y = 9 * 64 + 20, row = livingSheet(living, 0, level, 0, Y, 256, 1), X = row.h.findIndex(h => h > 300) + 1;
  expect(X).toBeGreaterThan(0);
  const s = livingSheet(living, 0, level, X - 1, Y - 1, 3, 3), d = direction(0, nodeAt(level, X), nodeAt(level, Y));
  const rise = steep(w, 0, level, s, 1, 1), first = growing(living, d, s, 4, rise, texel);
  s.warm[4]! += 272 - first.T;
  s.rain[4] = 3;
  s.hiddenM![4] = 0;
  s.spreadM![4] = 0;
  expect(growing(living, d, s, 4, rise, texel).snow).toBe(0);
  s.spreadM![4] = 1000;
  expect(growing(living, d, s, 4, rise, texel).snow).toBeGreaterThan(0.02);
});

it('integrates the cold tail and clips the lapse at sea level without a shelf of one sixth snow', async () => {
  const { lapse } = await import('../../../../../../src/makers/land/planet-sites/living/globe');
  const level = 4, texel = texelM(R, level), d = direction(0, 0, 0);
  const s = livingSheet(living, 0, level, 512, 512, 1, 1);
  s.lost[0] = 0;
  s.hiddenM![0] = 0;
  s.spreadM![0] = 1000;
  s.rain[0] = 5;
  for (const [seaK, h] of [[299, 3000], [269, 150], [265, 0]] as const) {
    s.h[0] = h;
    s.warm[0] = seaK;
    const g = growing(living, d, s, 0, [0, 0, 0], texel);
    let expected = 0;
    const step = 1 / 1024;
    for (let z = -8 + step / 2; z < 8; z += step) {
      const warmth = seaK - lapse(P) * Math.max(h + 1000 * z, 0);
      expected += step * Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) * grows(warmth, g.moist, 0, true).snow;
    }
    expect(g.snow).toBeCloseTo(expected, 6);
  }
});

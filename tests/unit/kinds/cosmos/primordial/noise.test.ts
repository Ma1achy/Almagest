import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { earlyLayers, noiseFade, noiseSlope } from '../../../../../src/kinds/cosmos/primordial/gas/young/noise.twin';
import { perlin } from '../../../../../src/kinds/cosmos/primordial/gas/young/stars';

// source: Ken Perlin, Improving Noise, reference gradients and quintic fade.
it('interpolates the selected signed axes and has zero noise at a lattice point', () => {
  expect([noiseFade(0), noiseFade(.5), noiseFade(1)]).toEqual([0, .5, 1]);
  expect([0, 3, 12, 14].map(h => noiseSlope(h, 1, 2, 4))).toEqual([3, -3, 3, 1]);
  expect(perlin(-11, 3, 4, 77)).toBe(0);
});

// source: a27c3b26c young star generator, including its row interpolation order.
it('keeps the gradients, fractional octaves and ridges on signed cells', () => {
  const values = [];
  for (let s = 0; s < 256; s++) for (let i = 0; i < 32; i++) {
    const seed = Math.imul(s, 0x8492cbf1);
    const point = [Math.fround((i - 16) * 1.492), Math.fround((s - 133) * .00983), Math.fround(-(s + i) * 1.323)] as const;
    values.push(perlin(...point, seed));
    for (const ridged of [false, true]) values.push(earlyLayers(...point, seed, 2.5, .625, ridged, perlin));
  }
  expect(createHash('sha256').update(Float64Array.from(values)).digest('hex'))
    .toBe('e5d4d807c607261df837d2de289cff9dee7dd2dbb0d05a34faa9f331fb45508e');
});

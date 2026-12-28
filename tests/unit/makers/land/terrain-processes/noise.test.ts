import { expect, it } from 'vitest';
import { fbm, gradientNoise3D, hash4, noise, ridges, slope } from '../../../../../src/makers/land/terrain-processes/noise';

it('leaves the last requested slope alone when only a value is needed', () => {
  ridges([37, -32, 171], 64, 20, 0.8, 3, 135, 2);
  const before = [...slope];
  expect(before.some(x => x !== 0)).toBe(true);
  fbm([4, 7, 8], 64, 20, 0.8, 3, 135, 2);
  expect(slope, 'Request slopes only for octaves that use them').toStrictEqual(before);
  noise(0.3, 0.4, 1.2, 33);
  expect(slope).toStrictEqual(before);
});

it('returns the same value with and without a gradient at and between lattice points', () => {
  for (let seed = 0; seed < 256; seed++) {
    const x = seed / 16, y = 1 - seed / 3, z = -seed / 13;
    const withSlope = gradientNoise3D(x, y, z, seed, hash4, [0, 0, 0]);
    expect(noise(x, y, z, seed)).toBe(withSlope);
  }
});

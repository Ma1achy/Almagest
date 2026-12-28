import { expect, it } from 'vitest';
import { fbm, gradientNoise3D, GradientNoiseRow, hash4, noise, ridges, slope } from '../../../../../src/makers/land/terrain/noise';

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

it('hashes each corner once per run in a cell while preserving the scalar gradient values', () => {
  const xs = [-1.2, -1.1, -1, -0.97, -0.97, -0.97, 2 ** 53];
  const ys = [0.1, 0.1, 0.1, 0.1, -0.2, -0.3, 5];
  const row = new GradientNoiseRow(xs.length);
  row.x.set(xs);
  row.y.set(ys);
  let reads = 0;
  const counted = (...args: Parameters<typeof hash4>) => { reads++; return hash4(...args); };
  for (const seed of [-231, 0, 194, 2 ** 32 + 17]) {
    reads = 0;
    row.sample(2.5, seed, counted);
    expect(reads, 'Reuse all eight corner hashes until either cell coordinate changes').toBe(4 * 8);
    for (let i = 0; i < xs.length; i++) {
      expect(row.values[i]).toBe(noise(xs[i]!, ys[i]!, 2.5, seed, [0, 0, 0]));
    }
  }
});

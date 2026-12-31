import { expect, it } from 'vitest';
import { RIPPLE_BANDS, rippleTiles } from '../../../../../src/makers/land/sea/ripples';

it('keeps the slope of the short waves on every level of its tiles, drawn or lost', () => {
  const { rows, bands, longestM } = rippleTiles(9.81, 0n);
  expect(bands.length).toBe(RIPPLE_BANDS);
  expect(longestM).toBeGreaterThan(2);
  expect(longestM).toBeLessThan(6);
  bands.forEach((band, i) => {
    const [, , first, , variance, , , cells] = rows.subarray(8 * i, 8 * i + 8) as unknown as number[];
    expect(variance).toBeCloseTo(band.slopeVariance, 6);
    if (i) expect(band.firstPerM).toBeCloseTo(bands[i - 1]!.lastPerM, 3);
    let from = 4 * first!;
    for (let n = cells!; n >= 8; n /= 2) {
      let square = 0, own = 0;
      for (let k = 0; k < n * n; k++) { square += rows[from + 4 * k + 2]!; own += rows[from + 4 * k]! ** 2 + rows[from + 4 * k + 1]! ** 2; }
      expect(square / (n * n) / band.slopeVariance).toBeCloseTo(1, 3);
      if (n === cells) expect(own / square).toBeCloseTo(1, 4);
      else expect(own).toBeLessThanOrEqual(square * 1.0001);
      from += 4 * n * n;
    }
  });
});

it('moves with time and comes back the same', () => {
  const still = rippleTiles(9.81, 0n), later = rippleTiles(9.81, 1n << 32n);
  expect(later.rows).not.toEqual(still.rows);
  expect(rippleTiles(9.81, 0n).rows).toEqual(still.rows);
});

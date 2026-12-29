import { describe, expect, it } from 'vitest';
import { blueNoiseRanks, BLUE_NOISE_SIZE } from '../../src/photometric/generated/blue-noise';

describe('march step blue noise', () => {
  const n = BLUE_NOISE_SIZE;
  const v = Array.from(blueNoiseRanks(), (r) => (r + 0.5) / (n * n));

  it('holds every rank once', () => {
    const ranks = Array.from(blueNoiseRanks()).sort((a, b) => a - b);
    expect(ranks).toEqual(Array.from({ length: n * n }, (_, i) => i));
  });

  it('spreads offsets over every 3 x 3 window, across the tile seams', () => {
    // The march's first frame averages a 3 x 3 tent: each window's mean
    // offset stays near 1/2 (white noise averages 0.08 off).
    let dev = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let s = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += v[((y + j + n) % n) * n + (x + i + n) % n]!;
      dev += Math.abs(s / 9 - 0.5);
    }
    expect(dev / (n * n)).toBeLessThan(0.045);
  });
});

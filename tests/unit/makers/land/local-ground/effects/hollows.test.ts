import { expect, it } from 'vitest';
import { Hollows } from '../../../../../../src/makers/land/local-ground/effects/hollows';

const n = 16, f = Math.fround;
const heights = Float32Array.from({ length: n * n }, (_, i) => {
  const x = i % n, y = Math.floor(i / n), a = f(Math.sqrt(f((x - 4) ** 2 + (y - 4) ** 2))), b = f(Math.sqrt(f((x - 11) ** 2 + (y - 10) ** 2)));
  return f(f(f(f(f(0.02) * x) + f(f(0.01) * y)) - f(0.5 * f(Math.exp(f(f(-a * a) / 6))))) - f(f(0.3) * f(Math.exp(f(f(-b * b) / 5)))));
});

// source: printed by cloud/planet-weather wet.rs Hollows::fill over the same heights (compiled from that branch).
const OLD = [[0.002, 9, 0.3300001323223114, 52, -0.27699274], [0.02, 33, 3.300000160932541, 35, -0.08996445], [1, 46, 5.509124582633376, 18, 0.0005917605]] as const;

it('stands water where the old Rust stands it, and as much', () => {
  const hollows = new Hollows(heights, n);
  for (const [run, count, held, first, level] of OLD) {
    const water = hollows.fill(run), wet = [...water.entries()].filter(([, v]) => !Number.isNaN(v));
    expect(wet.length).toBe(count);
    expect(wet.reduce((sum, [i, v]) => sum + (v - heights[i]!), 0)).toBeCloseTo(held, 5);
    expect(wet[0]![0]).toBe(first);
    expect(wet[0]![1]).toBeCloseTo(level, 5);
  }
});

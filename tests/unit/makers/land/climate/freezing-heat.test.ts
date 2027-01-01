import { expect, it } from 'vitest';
import { meanShareBelow, shareBelow } from '../../../../../src/universe/systems/air/climate/math';

it('stores nothing over a year that ends as warm as it began, however often the sea froze', () => {
  const way = [8, 3, -1, -9, -40, -90, -12, -2, 0.5, 60, 8];
  let sum = 0;
  for (let i = 1; i < way.length; i++) sum += meanShareBelow(way[i - 1]!, way[i]!, 2.2) * (way[i]! - way[i - 1]!);
  expect(Math.abs(sum)).toBeLessThan(1e-9);
});

it('is the mean of the frozen share over the way, and the share itself where nothing moves', () => {
  for (const [from, to] of [[-6, 4], [3, -2], [-50, 1], [0.2, 0.3]] as const) {
    let mean = 0;
    for (let i = 0; i < 4000; i++) mean += shareBelow(from + (to - from) * (i + 0.5) / 4000, 2.2) / 4000;
    expect(meanShareBelow(from, to, 2.2)).toBeCloseTo(mean, 5);
  }
  expect(meanShareBelow(0.7, 0.7, 2.2)).toBe(shareBelow(0.7, 2.2));
});

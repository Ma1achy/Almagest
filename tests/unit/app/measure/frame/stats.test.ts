import { expect, it } from 'vitest';
import { chance, clockStep, interval, line, misses, quantile, spread, studentT } from '../../../../../src/app/measure/frame/stats.dev';

it('gives median, tails and worst, and nothing of nothing', () => {
  expect(spread([4, 1, 3, 2, 100])).toEqual({ n: 5, p50: 3, p95: 80.8, p99: 96.16, worst: 100 });
  expect(spread([NaN, null, undefined])).toBeNull();
  expect(quantile([], .5)).toBeNaN();
});
it('counts frames that do not fit a refresh, and the longest run of them', () => {
  expect(misses([10, 17, 40, 10, 9, 17], 60)).toEqual({ hz: 60, frames: 6, missed: 3, share: .5, longestRun: 2 });
  expect(misses([10, 17, 8], 120).missed).toBe(2);
});
it('knows Student: table values', () => {
  for (const [level, dof, t] of [[.95, 4, 2.776], [.95, 9, 2.262], [.99, 5, 4.032], [.95, 1000, 1.962]] as const) expect(studentT(level, dof)).toBeCloseTo(t, 2);
  expect(interval([1]).hi).toBe(Infinity);
  const i = interval([1, 2, 3, 4, 5]); expect([i.lo, i.hi].map(x => +x.toFixed(3))).toEqual([1.037, 4.963]);
});
it('finds the step of a clock', () => { expect(clockStep([300000, 1200000, 500000])).toBe(100000); expect(clockStep([41, 1333, 97])).toBe(1); expect(clockStep([0, 0])).toBeNull(); });
it('separates fixed cost from cost per pixel', () => { const l = line([[1, 5], [2, 8], [4, 14]]); expect(l.fixed).toBeCloseTo(2); expect(l.slope).toBeCloseTo(3); });
it('draws the same lots from the same seed', () => { const a = chance(7), b = chance(7); expect([a(), a()]).toEqual([b(), b()]); });

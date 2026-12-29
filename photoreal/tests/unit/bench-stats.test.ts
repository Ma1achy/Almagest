import { describe, expect, it } from 'vitest';
import {
  distribution, droppedFrames, missedRefreshes, onTimeFraction, passBuckets, quantileSorted, refreshPeriodMs, PASS_BUCKETS,
} from '../../src/bench/stats';
import { decodeGpuTimestamps } from '../../src/photometric/renderer';

describe('benchmark statistics', () => {
  it('interpolates percentiles like the perf monitor', () => {
    const values = Array.from({length: 101}, (_, i) => 100 - i);
    const d = distribution(values);
    expect(d).toEqual({n: 101, mean: 50, p50: 50, p95: 95, p99: 99, max: 100});
    expect(quantileSorted([0, 10], .25)).toBe(2.5);
  });

  it('ignores non-finite samples and reports zeros when empty', () => {
    expect(distribution([NaN, Infinity, 4])).toMatchObject({n: 1, p50: 4, max: 4});
    expect(distribution([])).toEqual({n: 0, mean: 0, p50: 0, p95: 0, p99: 0, max: 0});
  });

  it('counts missed refreshes against the measured period', () => {
    const period = 1000 / 60;
    expect(missedRefreshes(period, period)).toBe(0);
    expect(missedRefreshes(period * 1.4, period)).toBe(0);
    expect(missedRefreshes(period * 2, period)).toBe(1);
    expect(missedRefreshes(100, period)).toBe(5);
    expect(droppedFrames([period, 2 * period, 3 * period], period)).toBe(3);
    expect(droppedFrames([50], null)).toBe(0);
    expect(onTimeFraction([period, period, 2 * period, period], period)).toBe(.75);
    expect(onTimeFraction([], period)).toBeNull();
  });

  it('takes the display period as the median idle interval', () => {
    const intervals = [16.6, 16.7, 16.7, 33.4, 16.6, 16.8, 250, 1];
    expect(refreshPeriodMs(intervals)).toBeCloseTo(16.7, 5);
    expect(refreshPeriodMs([16, 16])).toBeNull();
  });

  it('assigns every timestamped pass to exactly one stage', () => {
    // One distinct duration per slot: slot s lasts s + 1 ms, laid end to end.
    const data = new BigUint64Array(64);
    let mask = 0;
    let t = 1;
    for (const slot of [0, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 18, 19, 20, 21, 22, 23, 28, 29, 30]) {
      mask |= 1 << slot;
      data[2 * slot] = BigInt(t) * 1000000n;
      t += slot + 1;
      data[2 * slot + 1] = BigInt(t) * 1000000n;
    }
    const g = decodeGpuTimestamps(data, 0, mask);
    const b = passBuckets(g);
    expect(Object.keys(b)).toEqual([...PASS_BUCKETS]);
    expect(b.film).toBe(15);
    expect(b.march).toBe(30);
    expect(b.grid).toBe(31 + 8 + 9);
    expect(b.detector).toBe(19);
    expect(b.telescope).toBe(14 + 24);
    const sum = Object.values(b).reduce((a, x) => a + x, 0);
    expect(sum).toBeCloseTo(g.totalPassesMs, 9);
  });

  it('bounds the scene draw by the raster when field tiles ran before the march', () => {
    const data = new BigUint64Array(64);
    const slot = (id: number, begin: number, end: number) => {
      data[2 * id] = BigInt(begin) * 1000000n;
      data[2 * id + 1] = BigInt(end) * 1000000n;
      return 1 << id;
    };
    // M3 Pro, outside view: tiles at 1–2 ms, deposit and march 2–58, raster 58–59, and
    // the scene pass's begin stamped at 0 although its fragments ran 59–60.
    const mask = slot(10, 0, 1) | slot(28, 1, 2) | slot(30, 2, 30) | slot(29, 30, 58) | slot(12, 58, 59) | slot(19, 0, 60);
    const g = decodeGpuTimestamps(data, 0, mask);
    expect(g.subpasses.fieldTilesMs).toBe(1);
    expect(g.subpasses.sceneMs).toBe(1);
    const b = passBuckets(g);
    expect(b.scene).toBe(2);
    expect(b.march).toBe(28);
  });

  it('keeps film time out of the scene dependency bound', () => {
    const data = new BigUint64Array(64);
    const slot = (id: number, begin: number, end: number) => {
      data[2 * id] = BigInt(begin) * 1000000n;
      data[2 * id + 1] = BigInt(end) * 1000000n;
      return 1 << id;
    };
    // Film runs after the scene; the scene's fragment start must not move past it.
    const mask = slot(12, 1, 5) | slot(19, 1, 9) | slot(14, 10, 30);
    const g = decodeGpuTimestamps(data, 0, mask);
    expect(g.subpasses.sceneMs).toBe(4);
    expect(g.subpasses.filmMs).toBe(20);
  });
});

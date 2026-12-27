// Summary statistics for benchmark samples. Pure functions over numbers, so
// the same rules apply to any platform's samples.

import type { GpuPassTimingsMs } from '../../engine/frame-telemetry';
export { fpsSummary, type FpsSummary } from './places';

export interface Dist {
  n: number;
  mean: number;
  p50: number;
  p95: number;
  p99: number;
  max: number;
}

export const EMPTY_DIST: Readonly<Dist> = Object.freeze({n: 0, mean: 0, p50: 0, p95: 0, p99: 0, max: 0});

/** Three decimals: microsecond resolution in milliseconds. */
export function round3(x: number): number {
  return Number.isFinite(x) ? Math.round(x * 1000) / 1000 : 0;
}

/** Linearly interpolated quantile of sorted values, as the perf monitor computes it. */
export function quantileSorted(sorted: ArrayLike<number>, q: number): number {
  const n = sorted.length;
  if (!n) return 0;
  const pos = Math.min(Math.max(q, 0), 1) * (n - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(lo + 1, n - 1);
  return sorted[lo]! * (1 - (pos - lo)) + sorted[hi]! * (pos - lo);
}

/** Count, mean, median, 95th and 99th percentiles and maximum of the finite values. */
export function distribution(values: Iterable<number>): Dist {
  const finite = Float64Array.from([...values].filter(Number.isFinite)).sort();
  const n = finite.length;
  if (!n) return {...EMPTY_DIST};
  let sum = 0;
  for (const v of finite) sum += v;
  return {
    n,
    mean: round3(sum / n),
    p50: round3(quantileSorted(finite, .5)),
    p95: round3(quantileSorted(finite, .95)),
    p99: round3(quantileSorted(finite, .99)),
    max: round3(finite[n - 1]!),
  };
}

/** Display refresh period from idle callback intervals: their median, which ignores the odd late callback. */
export function refreshPeriodMs(intervals: number[]): number | null {
  const valid = intervals.filter(x => Number.isFinite(x) && x > 2 && x < 200);
  if (valid.length < 5) return null;
  return quantileSorted(Float64Array.from(valid).sort(), .5);
}

/** Refresh periods a frame interval spans beyond its own: 0 when on time, 1 when one refresh was missed. */
export function missedRefreshes(intervalMs: number, refreshMs: number): number {
  if (!(refreshMs > 0) || !Number.isFinite(intervalMs)) return 0;
  return Math.max(0, Math.round(intervalMs / refreshMs) - 1);
}

export function droppedFrames(intervals: number[], refreshMs: number | null): number {
  if (!refreshMs) return 0;
  return intervals.reduce((sum, dt) => sum + missedRefreshes(dt, refreshMs), 0);
}

/** Fraction of intervals that met the display: within half a refresh of one period. */
export function onTimeFraction(intervals: number[], refreshMs: number | null): number | null {
  if (!refreshMs || !intervals.length) return null;
  return round3(intervals.filter(dt => dt <= 1.5 * refreshMs).length / intervals.length);
}

export const PASS_BUCKETS = ['grid', 'march', 'cullSortRaster', 'scene', 'telescope', 'detector', 'film', 'display'] as const;
export type PassBucket = typeof PASS_BUCKETS[number];

/**
 * Group the renderer's timestamped passes into the benchmark's stages. Detector
 * noise is drawn inside the display compose, so `detector` is the metering pass
 * and `display` the compose that also applies noise and the display transform.
 */
export function passBuckets(g: GpuPassTimingsMs): Record<PassBucket, number> {
  const s = g.subpasses;
  return {
    grid: (s.dustDepositMs ?? 0) + s.extSplatMs + s.extResolveMs,
    march: s.dustVolumeMs ?? 0,
    cullSortRaster: s.lodSpawnMs + s.clearMs + s.cullCountMs + s.prefixMs + s.scatterMs + s.sortMs +
      s.rasterTilesMs + s.filterRasterMs,
    scene: s.sceneMs + (s.fieldTilesMs ?? 0) + s.filterSceneMs,
    telescope: s.telescopeMs + s.filterTelescopeMs,
    detector: s.autoExposureMs ?? 0,
    film: s.filmMs ?? 0,
    display: s.composeSkyMs + (s.lookMs ?? 0),
  };
}

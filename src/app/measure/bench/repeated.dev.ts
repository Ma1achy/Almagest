import { attempt, succeeded } from '../../../core/result';
import { unusable } from '../../../session/agent-tools/answer';
import { interval, median, quantile } from '../frame/stats.dev';

export interface Trial {
  pageMs: number;
  workerMs: number;
  chipMs: number | null;
  sumMs: number | null;
  chipPerSum: number | null;
  allocatedRowBytes: number;
  heapChangeBytes: number | null;
  allocatedHeapBytes: number | null;
  reclaimedHeapBytes: number | null;
  jobs: number;
  buffersSent: number;
  buffersMade: number;
  sentBytes: number;
  late: number;
  rays: number | null;
  stepsPerRay: number | null;
}
type Metric = keyof Trial;
type Costs = Partial<Record<Metric, { median: number; p95: number; worst: number }>>;
export interface Reading { place: string; motion: string; originHeightM?: number; runs: Costs[] }
export interface Conditions {
  route: string;
  version: string;
  seed: number;
  device: string;
  widthPx: number;
  heightPx: number;
  settings: object;
}

export function costs(frames: Trial[]): Costs {
  const result: Costs = {};
  for (const name of Object.keys(frames[0]!) as Metric[]) {
    const values = frames.flatMap(f => f[name] ?? []);
    if (values.length === frames.length) result[name] = { median: median(values), p95: quantile(values, .95), worst: Math.max(...values) };
  }
  return result;
}

export function baseline(text: string, expected: Conditions, places: readonly Reading[]) {
  const parsed = attempt(() => JSON.parse(text) as Conditions & { rows: Reading[] },
    () => ({ kind: 'usage', say: 'Give --against a bench JSON file' } as const));
  if (!parsed.ok) return parsed;
  const old = parsed.value;
  for (const key of Object.keys(expected) as (keyof Conditions)[]) {
    if (JSON.stringify(old?.[key]) !== JSON.stringify(expected[key])) return unusable('Use the same ' + key + ' for both benchmarks');
  }
  if (!Array.isArray(old.rows) || old.rows.length !== places.length) return unusable('Use the same places for both benchmarks');
  for (const [i, row] of old.rows.entries()) {
    if (row?.place !== places[i]!.place || row?.motion !== places[i]!.motion) return unusable('Use the same route for both benchmarks');
    if (row.originHeightM !== undefined && !Number.isFinite(row.originHeightM)) return unusable('Give a finite route height in metres');
    if (!Array.isArray(row.runs) || row.runs.length < 2) return unusable('Measure at least two runs on both sides of a comparison');
    for (const run of row.runs) {
      if (!run?.pageMs || !Object.values(run).every(v => v && [v.median, v.p95, v.worst].every(Number.isFinite)
          && v.median <= v.p95 && v.p95 <= v.worst)) return unusable('Give complete bench runs with finite frame costs');
    }
  }
  return succeeded(old.rows);
}

export function difference(before: number[], after: number[], looks = 1) {
  // source: two-sided Student intervals for separate sets of runs, Bonferroni correction across both sides and all readings
  const level = 1 - .05 / (2 * looks);
  const range = (values: number[]) => {
    const { lo, hi } = interval(values, level);
    return [Math.min(lo, ...values), Math.max(hi, ...values)] as const;
  };
  const a = range(before), b = range(after), old = median(before), now = median(after);
  const real = before.length > 1 && after.length > 1 && (a[1] < b[0] || b[1] < a[0]);
  return { old, new: now, change: now - old, verdict: real ? 'real' : 'noise', oldRange: a, newRange: b };
}

export function compareRuns(before: Reading[], after: Reading[]) {
  const pairs = after.flatMap(({ place, motion, runs }, i) => {
    const old = before[i]!.runs;
    const keys = Object.keys(runs[0]!) as Metric[];
    return keys.flatMap(metric => {
      if (metric === 'chipMs' || metric === 'sumMs' || ![...old, ...runs].every(run => run[metric])) return [];
      return (['median', 'p95', 'worst'] as const).map(stat => {
        const series = (group: Costs[]) => group.map(run => run[metric]![stat]);
        return { place, motion, metric, stat, before: series(old), after: series(runs) };
      });
    });
  });
  return pairs.map(({ before, after, ...label }) => ({ ...label, ...difference(before, after, pairs.length) }));
}

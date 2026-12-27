// Numbers about samples. Pure functions, so a native build or the report can use the same rules.

export interface Spread { n: number; p50: number; p95: number; p99: number; worst: number }
export { fpsSummary, type FpsSummary } from '../../bench/places';

export const finite = (xs: Iterable<number | null | undefined>) => [...xs].filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
export const round = (x: number, places = 3) => { const k = 10 ** places; return Math.round(x * k) / k; };

/** Interpolated quantile; NaN of nothing, never 0. */
export function quantile(values: Iterable<number>, q: number): number {
  const s = finite(values).sort((a, b) => a - b);
  if (!s.length) return NaN;
  const at = Math.min(Math.max(q, 0), 1) * (s.length - 1), lo = Math.floor(at), hi = Math.min(lo + 1, s.length - 1);
  return s[lo]! + (s[hi]! - s[lo]!) * (at - lo);
}
export const median = (values: Iterable<number>) => quantile(values, .5);

/** Median, 95th, 99th and worst; null where there is no sample. Deliberately no mean. */
export function spread(values: Iterable<number | null | undefined>): Spread | null {
  const s = finite(values);
  if (!s.length) return null;
  return { n: s.length, p50: round(quantile(s, .5)), p95: round(quantile(s, .95)), p99: round(quantile(s, .99)), worst: round(quantile(s, 1)) };
}

export interface Misses { hz: number; frames: number; missed: number; share: number; longestRun: number }
/** Frames whose cost does not fit one refresh. For free-running frames this says what a display would miss, since vsync is not in the cost. `slack` is for the display's own jitter. */
export function misses(costs: readonly number[], hz: number, slack = 0): Misses {
  const period = 1000 / hz + slack; let missed = 0, run = 0, longestRun = 0;
  for (const c of costs) if (c > period) { missed++; longestRun = Math.max(longestRun, ++run); } else run = 0;
  return { hz, frames: costs.length, missed, share: costs.length ? round(missed / costs.length, 4) : 0, longestRun };
}

function logGamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, .001208650973866179, -.000005395239384953];
  let s = 1.000000000190015; const t = x + 5.5 - (x + .5) * Math.log(x + 5.5);
  c.forEach((k, i) => { s += k / (x + 1 + i); });
  return -t + Math.log(2.5066282746310005 * s / x);
}
/** Regularised incomplete beta function, by its continued fraction. */
function beta(a: number, b: number, x: number): number {
  if (x <= 0) return 0; if (x >= 1) return 1;
  if (x > (a + 1) / (a + b + 2)) return 1 - beta(b, a, 1 - x);
  const tiny = 1e-300; let c = 1, d = 1 / Math.max(1 - (a + b) * x / (a + 1), tiny), h = d;
  for (let m = 1; m < 300; m++) {
    for (const k of [m * (b - m) * x / ((a + 2 * m - 1) * (a + 2 * m)), -(a + m) * (a + b + m) * x / ((a + 2 * m) * (a + 2 * m + 1))]) {
      d = 1 + k * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + k / c; if (Math.abs(c) < tiny) c = tiny; d = 1 / d; h *= c * d;
    }
    if (Math.abs(c * d - 1) < 1e-12) break;
  }
  return Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x)) * h / a;
}
/** t such that a Student variable stays within +-t with probability `level`. */
export function studentT(level: number, dof: number): number {
  let lo = 0, hi = 1e4;
  for (let i = 0; i < 100; i++) { const t = (lo + hi) / 2; if (1 - beta(dof / 2, .5, dof / (dof + t * t)) < level) lo = t; else hi = t; }
  return (lo + hi) / 2;
}

export interface Interval { n: number; mid: number; lo: number; hi: number; sd: number }
/** Student's interval of the mean of independent values; it is infinitely wide below two. */
export function interval(values: readonly number[], level = .95): Interval {
  const n = values.length, mid = values.reduce((a, b) => a + b, 0) / n;
  if (n < 2) return { n, mid: n ? mid : NaN, lo: -Infinity, hi: Infinity, sd: NaN };
  const sd = Math.sqrt(values.reduce((s, x) => s + (x - mid) ** 2, 0) / (n - 1)), half = studentT(level, n - 1) * sd / Math.sqrt(n);
  return { n, mid, lo: mid - half, hi: mid + half, sd };
}

/** Least squares y = fixed + slope x. */
export function line(points: readonly (readonly [number, number])[]): { fixed: number; slope: number } {
  const n = points.length, mx = points.reduce((s, p) => s + p[0], 0) / n, my = points.reduce((s, p) => s + p[1], 0) / n;
  const xx = points.reduce((s, p) => s + (p[0] - mx) ** 2, 0), slope = xx ? points.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / xx : NaN;
  return { fixed: my - slope * mx, slope };
}

/** The step of a clock, from differences it gave: the greatest common divisor in whole nanoseconds; 1 means no step was seen. */
export function clockStep(differencesNs: Iterable<number>): number | null {
  let g = 0;
  for (const d of differencesNs) { let a = Math.round(Math.abs(d)), b = g; if (!Number.isFinite(a) || !a) continue; while (b) [a, b] = [b, a % b]; g = a; if (g === 1) break; }
  return g || null;
}

/** Repeatable chance (mulberry32): a plan drawn by lot can be drawn again. */
export function chance(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

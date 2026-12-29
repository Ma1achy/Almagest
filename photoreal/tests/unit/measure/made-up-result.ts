import { compare } from '../../../src/measure/compare';
import { VERSION, type Result, type Run } from '../../../src/measure/schema';

const spread = { n: 60, p50: 12, p95: 15, p99: 18, worst: 21 };
export const run: Run = { id: 'inside/fast', scene: 'inside', move: 'fast', arm: null, group: null, build: 'now', settings: {}, size: { width: 3024, height: 1890 }, drive: 'free', pace: 'whole', status: 'ok', why: null,
  frames: { cost: spread, latency: spread, cpu: spread, gpu: null, misses: [{ hz: 60, frames: 60, missed: 1, share: .0167, longestRun: 1 }], longestStallMs: 21, drawn: 60, asked: 60 }, load: null,
  memory: { liveBytes: 1, peakBytes: 2 ** 30, owners: {} }, uploads: null, quality: { frames: [], still: null, moving: { over2: .1, seen: .01, strong: 1, detail: .8, ghost: .02, flicker: 1 } }, counters: null, raw: null };
export const result = (): Result => JSON.parse(JSON.stringify({ schema: 'almagest.measure', version: VERSION, id: 'x', at: '2026-12-24T00:00:00Z', seconds: 1, scenes: 'set', machine: { gpu: 'Apple M3 Pro', adapter: 'hardware', vendor: 'apple', architecture: 'metal-3', os: 'macOS', browser: '143.0.1', cores: 12, load: [1, 2], dpr: 2, refreshHz: 60, features: [] },
  clock: { pageMs: .1, stampNs: 1 }, builds: [{ name: 'now', commit: 'abc', dirty: false }], chip: { state: 'clean', why: [], bestMs: 1, slowdown: 1, driftPercent: 0, useBefore: 0 }, runs: [run],
  compares: [{ scene: 'inside', move: 'fast', a: 'old', b: 'new', ...compare([]), quality: { a: null, b: null } }], profiles: [], overhead: null, notes: [] }));

import { compare } from '../../../../../../src/app/measure/bench/compare.dev';
import { VERSION, type Result, type Run } from '../../../../../../src/app/measure/schema.dev';

const spread = { n: 60, p50: 12, p95: 15, p99: 18, worst: 21 };
export const run: Run = { id: 'disc/fast', scene: 'disc', address: 'UnG 4P6B EHH4-D', move: 'fast', arm: null, group: null, build: 'now', settings: {}, size: { width: 3024, height: 1890 }, drawnSize: { width: 3024, height: 1890 }, drive: 'free', pace: 'whole', status: 'ok', why: null,
  frames: { cost: spread, fps: { median: 83.33, worstHundredth: 47.62 }, latency: spread, cpu: spread, gpu: null, misses: [{ hz: 60, frames: 60, missed: 1, share: .0167, longestRun: 1 }], longestStallMs: 21, drawn: 60, asked: 60 }, load: null,
  partsMs: { march: 8.5, display: 3.5 }, stillLoading: [],
  memory: { liveBytes: 1, peakBytes: 2 ** 30, owners: {} }, uploads: null, quality: { frames: [], still: null, moving: { over2: .1, seen: .01, strong: 1, detail: .8, ghost: .02, flicker: 1 } }, counters: null, raw: null };
export const result = (): Result => JSON.parse(JSON.stringify({ schema: 'almagest.measure', version: VERSION, id: 'x', at: '2026-12-26T00:00:00Z', seconds: 1, scenes: 'set', machine: { gpu: 'Apple M3 Pro', adapter: 'hardware', vendor: 'apple', architecture: 'metal-3', os: 'macOS', browser: '143.0.1', cores: 12, load: [1, 2], dpr: 2, refreshHz: 60, features: [] },
  clock: { pageMs: .1, stampNs: 1 }, builds: [{ name: 'now', commit: 'abc', dirty: false }], chip: { state: 'clean', why: [], bestMs: 1, slowdown: 1, driftPercent: 0, useBefore: 0 }, runs: [run],
  compares: [{ scene: 'disc', move: 'fast', a: 'old', b: 'new', ...compare([]), quality: { a: null, b: null } }], profiles: [], overhead: null, notes: [] }));

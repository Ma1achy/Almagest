import { describe, expect, it } from 'vitest';
import { BENCH_SCHEMA_VERSION, validateReport, type BenchmarkReport, type DeviceRecord } from '../../src/bench/schema';
import { CANVASES, OPTICS, SCENARIO_SET_VERSION, SCENES, SUITES, findSuite, planRuns } from '../../src/bench/scenarios';
import { estimateDurationMs, runBenchmark, type BenchEngine, type BenchHost, type EngineFrame } from '../../src/bench/runner';
import { paths } from '../motion-paths';
import { decodeGpuTimestamps } from '../../src/photometric/renderer';

const device: DeviceRecord = {
  backend: 'webgpu', adapter: {vendor: 'test', architecture: 'fake', device: null, description: null, isFallbackAdapter: false},
  adapterFeatures: ['timestamp-query'], deviceFeatures: ['timestamp-query'], limits: {maxBufferSize: 1 << 28},
  shaderF16: false, subgroups: null, timestampQuery: true, gpuTier: 0, reducedFeatures: false,
  devicePixelRatio: 2, cssWidth: 640, cssHeight: 400, refreshHz: null,
  userAgent: 'test', platform: 'test', hardwareConcurrency: 8, deviceMemoryGb: null,
};

/** A 60 Hz display whose engine draws while moving or refining and takes `cost` ms of GPU time per frame. */
function fixture(options: {cost?: number; skip?: string; failOn?: string; frameMs?: number} = {}) {
  let clock = 0;
  let pose: unknown = null;
  let pending = 0;
  let refine = 0;
  let profiling = false;
  let scene = '';
  const host: BenchHost = {
    now: () => clock,
    nextFrame: async () => (clock += 1000 / 60),
    hidden: () => false,
    device: () => structuredClone(device),
    build: () => ({app: 'rosse-photoreal', version: '0.1.0', commit: 'abc', dirty: false, mode: 'build', platform: 'web'}),
    view: () => ({width: 640, height: 400, dpr: 2}),
  };
  const timings = () => {
    const data = new BigUint64Array(64);
    data[24] = 1000000n;
    data[25] = BigInt(1000000 + (options.cost ?? 4) * 1e6);
    return decodeGpuTimestamps(data, 0, 1 << 12);
  };
  const engine: BenchEngine<number> = {
    backend: 'webgpu',
    timestampQuery: true,
    ok: () => true,
    begin: () => 'saved',
    end: state => expect(state).toBe('saved'),
    loadScene: s => {
      scene = s.id;
      pending = 1;
      refine = 5;
      return s.id === options.skip ? 'not supported' : null;
    },
    setOptics: () => { pending = 1; },
    setCanvas: () => {},
    actualSize: () => ({width: 640, height: 400}),
    path: () => [
      ...Array.from({length: 20}, (_, i) => ({pose: i, phase: 'flight' as const})),
      ...Array.from({length: 10}, () => ({pose: 19, phase: 'hold' as const})),
      ...Array.from({length: 6}, (_, i) => ({pose: 19 - i, phase: 'reverse' as const})),
    ],
    poseCounts: () => ({flight: 20, hold: 10, reverse: 6}),
    setPose: p => {
      if (p !== pose) pending = 1;
      pose = p;
    },
    edit: () => { pending = 1; refine = 3; },
    frame: (): EngineFrame => {
      if (scene === options.failOn) throw new Error('boom');
      const wanted = pending > 0 || refine > 0;
      if (!wanted) return {wanted, rendered: false, detectorOnly: false, cpuMs: .01, renderCpuMs: null, activeSplats: null, refining: false};
      pending = 0;
      if (refine > 0) refine--;
      clock += options.frameMs ?? 0;
      return {
        wanted, rendered: true, detectorOnly: false, cpuMs: 2, renderCpuMs: 1.5, activeSplats: 1000,
        gpu: profiling ? Promise.resolve(timings()) : undefined,
        done: Promise.resolve(), refining: refine > 0,
      };
    },
    setProfiling: on => { profiling = on; },
    memory: () => ({liveBytes: 100, peakBytes: 200}),
    resetPeak: () => {},
    quality: () => ({qualityTier: 'desktop_96k', settings: {nStellar: 1}}),
    boot: () => ({firstFrameMs: 120, settledMs: 900}),
  };
  return {host, engine};
}

describe('benchmark scenario set', () => {
  it('names unique scenes that exist in the motion paths', () => {
    expect(SCENARIO_SET_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}\.\d+$/);
    const ids = SCENES.map(s => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    const flights = new Set(paths.map(p => p.name));
    for (const scene of SCENES) expect(flights.has(scene.path), scene.path).toBe(true);
    expect(new Set(SCENES.map(s => s.group))).toEqual(new Set(['inside', 'outside', 'multi']));
    expect(OPTICS.map(o => o.id)).toEqual(['survey', 'hst', 'film', 'eye']);
    expect(CANVASES.map(c => c.id)).toEqual(['native', 'dpr1']);
  });

  it('plans every suite grouped by scene', () => {
    for (const suite of SUITES) {
      const runs = planRuns(suite);
      expect(runs.length).toBeGreaterThan(0);
      expect(new Set(runs.map(r => r.id)).size).toBe(runs.length);
      const order = runs.map(r => r.scene.id).filter((id, i, a) => a[i - 1] !== id);
      expect(new Set(order).size).toBe(order.length);
    }
    expect(planRuns(findSuite('full'))).toHaveLength(SCENES.length * OPTICS.length * CANVASES.length);
    expect(planRuns(findSuite('standard'))).toHaveLength(38);
    expect(() => findSuite('nope')).toThrow();
  });

  it('estimates a suite from its pose counts', () => {
    const counts = () => ({flight: 180, hold: 120, reverse: 60});
    const standard = estimateDurationMs(findSuite('standard'), counts);
    expect(standard).toBeGreaterThan(38 * 6000);
    expect(estimateDurationMs(findSuite('short'), counts)).toBeLessThan(standard / 10);
  });
});

describe('benchmark report', () => {
  it('a runner pass over a fake engine produces a valid report', async () => {
    const {host, engine} = fixture();
    const progress: number[] = [];
    const report = await runBenchmark(host, engine, {suite: findSuite('short'), onProgress: p => progress.push(p.fraction)});
    expect(validateReport(report)).toEqual([]);
    expect(report.schemaVersion).toBe(BENCH_SCHEMA_VERSION);
    expect(report.completed).toBe(true);
    expect(report.device.refreshHz).toBeCloseTo(60, 3);
    expect(report.runs.map(r => r.status)).toEqual(['ok', 'ok']);
    const run = report.runs[0]!;
    expect(run.edits?.model.firstFrameMs).toBeGreaterThan(0);
    expect(run.load?.timedOut).toBe(false);
    const flight = run.phases.flight!;
    expect(flight.rendered).toBe(20);
    expect(flight.fps).toBeCloseTo(60, 0);
    expect(flight.droppedFrames).toBe(0);
    expect(flight.gpu.coverage).toBe(1);
    expect(flight.gpu.passes?.cullSortRaster.p50).toBe(4);
    // A converged hold draws nothing after the first refinement frames.
    expect(run.phases.hold!.rendered).toBe(0);
    expect(run.settleAfterStopMs).toBe(0);
    expect(run.frames?.rows.length).toBe(36);
    expect(report.profilingOverhead?.on.frames).toBeGreaterThan(0);
    expect(report.summary.heaviestPass).toBe('cullSortRaster');
    expect(progress.at(-1)).toBeLessThanOrEqual(1);
    // The report is plain JSON.
    expect(validateReport(JSON.parse(JSON.stringify(report)))).toEqual([]);
  });

  it('records skipped, failed and cancelled runs', async () => {
    const skipped = fixture({skip: 'i60'});
    const a = await runBenchmark(skipped.host, skipped.engine, {suite: findSuite('short')});
    expect(a.runs.map(r => r.status)).toEqual(['skipped', 'skipped']);
    expect(validateReport(a)).toEqual([]);

    const failing = fixture({failOn: 'i60'});
    const b = await runBenchmark(failing.host, failing.engine, {suite: findSuite('short')});
    expect(b.runs.every(r => r.status === 'failed')).toBe(true);
    expect(b.errors.length).toBeGreaterThan(0);
    expect(validateReport(b)).toEqual([]);

    const cancel = fixture();
    let calls = 0;
    const c = await runBenchmark(cancel.host, cancel.engine, {suite: findSuite('short'), cancelled: () => ++calls > 60});
    expect(c.cancelled).toBe(true);
    expect(c.completed).toBe(false);
    expect(c.runs).toHaveLength(2);
    expect(c.runs.at(-1)!.status).toBe('cancelled');
    expect(validateReport(c)).toEqual([]);
  });

  it('summarises the phases a slow device reaches and counts the poses it skips', async () => {
    // 400 ms frames: the 333 ms flight shows one frame, and the hold and reverse are skipped whole or in part.
    const {host, engine} = fixture({frameMs: 400});
    const report = await runBenchmark(host, engine, {suite: findSuite('short')});
    expect(validateReport(report)).toEqual([]);
    expect(report.errors).toEqual([]);
    for (const run of report.runs) {
      expect(run.status).toBe('ok');
      const flight = run.phases.flight!;
      expect(flight.rendered).toBeGreaterThan(0);
      expect(flight.fps).toBeLessThan(5);
      const seen = Object.values(run.phases).reduce((n, p) => n + p.callbacks + p.posesSkipped, 0);
      expect(seen).toBeLessThanOrEqual(30 + 20 + 10);
    }
  });

  it('rejects malformed reports with a path to each problem', () => {
    expect(validateReport(null)).toEqual(['$: expected an object']);
    const {host, engine} = fixture();
    return runBenchmark(host, engine, {suite: findSuite('short'), frames: false}).then(report => {
      const broken = structuredClone(report) as unknown as Record<string, unknown> & BenchmarkReport;
      (broken as {schemaVersion: number}).schemaVersion = 99;
      delete (broken as Partial<BenchmarkReport>).device;
      broken.runs[0]!.phases.flight!.intervalMs.p95 = -1;
      (broken.runs[0] as {status: string}).status = 'done';
      const errors = validateReport(broken);
      expect(errors).toContain('$.schemaVersion: expected 1');
      expect(errors).toContain('$.device: missing');
      expect(errors).toContain('$.runs[0].phases.flight.intervalMs: percentiles out of order');
      expect(errors.some(e => e.startsWith('$.runs[0].status'))).toBe(true);
    });
  });
});

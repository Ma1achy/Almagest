import { describe, expect, it } from 'vitest';
import { BENCH_SCHEMA_VERSION, validateReport, type BenchmarkReport, type DeviceRecord, type RunRecord } from '../../src/app/bench/schema';
import { CANVASES, GATE_DPR1, OPTICS, SCENARIO_SET_VERSION, SCENES, SUITES, findSuite, planRuns, restrictSuite } from '../../src/app/bench/scenarios';
import { LADDER_STEP, SWAPCHAIN_BYTES_PER_PIXEL, estimateDurationMs, fitArea, ladderArea, resumeFrom, runBenchmark, type BenchCheckpoint, type BenchEngine, type BenchHost, type EngineFrame } from '../../src/app/bench/runner';
import { DUPLICATE_NATIVE, gate } from '../../src/app/bench/gate';
import { decodeGpuTimestamps } from '../../src/engine/renderer';

const device: DeviceRecord = {
  backend: 'webgpu', adapter: {vendor: 'test', architecture: 'fake', device: null, description: null, isFallbackAdapter: false},
  adapterFeatures: ['timestamp-query'], deviceFeatures: ['timestamp-query'], limits: {maxBufferSize: 1 << 28}, deviceLimits: {maxBufferSize: 1 << 28},
  shaderF16: false, subgroups: null, timestampQuery: true, gpuTier: 0, reducedFeatures: false,
  devicePixelRatio: 2, cssWidth: 640, cssHeight: 400, refreshHz: null,
  userAgent: 'test', platform: 'test', hardwareConcurrency: 8, deviceMemoryGb: null, safeAreaPx: null,
};

/** A 60 Hz display whose engine draws while moving or refining and takes `cost` ms of GPU time per frame. */
interface FixtureOptions {
  cost?: number; skip?: string; failOn?: string; frameMs?: number; holdRefine?: number;
  budgetBytes?: number; mobile?: boolean;
  /**
   * Lose the device on the first frame at a canvas at least this large; recover after this many callbacks (null: never).
   * `gone`: the browser then refuses new adapters (WebKit), and the device record cannot be read.
   */
  lose?: {area: number; recoverAfter: number | null; gone?: boolean; repeat?: boolean};
}

function fixture(options: FixtureOptions = {}) {
  let clock = 0;
  let area = 0;
  let lost = false;
  let down = 0;
  const gpu = {ok: true, recoveries: 0, reason: null as string | null, unavailable: false};
  let pose: unknown = null;
  let pending = 0;
  let refine = 0;
  let profiling = false;
  let scene = '';
  const host: BenchHost = {
    now: () => clock,
    nextFrame: async () => {
      if (!gpu.ok && options.lose?.recoverAfter != null && ++down >= options.lose.recoverAfter) gpu.ok = true;
      return (clock += 1000 / 60);
    },
    hidden: () => false,
    device: () => {
      if (gpu.unavailable) throw new Error('no adapter to describe');
      return structuredClone(device);
    },
    build: () => ({app: 'almagest', version: '0.1.0', commit: 'abc', dirty: false, mode: 'build', platform: 'web'}),
    view: () => ({width: 640, height: 400, dpr: 2}),
    memoryBudget: () => ({budgetBytes: options.budgetBytes ?? null, source: 'test', mobile: options.mobile ?? false, jsHeapLimitBytes: null,
      frameGpuBudgetMs: options.mobile ? 1500 : null}),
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
    ok: () => gpu.ok,
    gpuStatus: () => ({...gpu}),
    begin: () => 'saved',
    end: state => expect(state).toBe('saved'),
    loadScene: s => {
      scene = s.id;
      pending = 1;
      refine = 5;
      return s.id === options.skip ? 'not supported' : null;
    },
    setOptics: () => { pending = 1; },
    setCanvas: (w, h) => { area = w * h; },
    actualSize: () => ({width: 640, height: 400}),
    path: () => [
      ...Array.from({length: 20}, (_, i) => ({pose: i, phase: 'flight' as const})),
      ...Array.from({length: 10}, () => ({pose: 19, phase: 'hold' as const})),
      ...Array.from({length: 6}, (_, i) => ({pose: 19 - i, phase: 'reverse' as const})),
    ],
    poseCounts: () => ({flight: 20, hold: 10, reverse: 6}),
    setPose: p => {
      if (p !== pose) pending = 1;
      // Arriving at the last flight pose leaves work to refine into the hold.
      if (p !== pose && p === 19 && options.holdRefine) refine = options.holdRefine;
      pose = p;
    },
    edit: () => { pending = 1; refine = 3; },
    frame: (): EngineFrame => {
      if (scene === options.failOn) throw new Error('boom');
      if (options.lose && (!lost || options.lose.repeat) && gpu.ok && area >= options.lose.area) {
        lost = true;
        down = 0;
        Object.assign(gpu, {ok: false, recoveries: gpu.recoveries + 1, reason: 'Graphics device lost',
          unavailable: Boolean(options.lose.gone)});
      }
      if (!gpu.ok) return {wanted: true, rendered: false, detectorOnly: false, cpuMs: .01, renderCpuMs: null, activeSplats: null, refining: false};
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
    // 50 MB of scene data plus 64 bytes per canvas pixel.
    memory: () => ({liveBytes: 50e6 + 64 * area, peakBytes: 50e6 + 64 * area}),
    resetPeak: () => {},
    quality: () => ({qualityTier: 'desktop_96k', settings: {nStellar: 1}}),
    boot: () => ({firstFrameMs: 120, settledMs: 900}),
  };
  return {host, engine};
}

describe('benchmark scenario set', () => {
  it('names unique places in the one universe', () => {
    expect(SCENARIO_SET_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}\.\d+$/);
    const ids = SCENES.map(s => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(['disc', 'galaxy', 'cluster', 'merger', 'system', 'planet', 'ground', 'plants']);
    for (const scene of SCENES) expect(scene.number, scene.id).toMatch(/^Un[GS] /);
    expect(new Set(SCENES.map(s => s.group))).toEqual(new Set(['galaxy', 'universe', 'system', 'surface']));
    expect(OPTICS.map(o => o.id)).toEqual(['survey', 'hst', 'film', 'eye']);
    expect(CANVASES.map(c => c.id)).toEqual(['dpr1', 'native']);
  });

  it('plans survey at DPR 1, survey at native size, then the other optics at each size', () => {
    const pass = (r: {canvas: {id: string}; optics: {id: string}}) => (r.canvas.id === 'native' ? 1 : 0) + (r.optics.id === 'survey' ? 0 : 2);
    for (const suite of SUITES) {
      const runs = planRuns(suite);
      expect(runs.length).toBeGreaterThan(0);
      expect(new Set(runs.map(r => r.id)).size).toBe(runs.length);
      const passes = runs.map(pass);
      expect(passes).toEqual([...passes].sort((a, b) => a - b));
      for (const p of [0, 1, 2, 3]) {
        const order = runs.filter(r => pass(r) === p).map(r => r.scene.id).filter((id, i, a) => a[i - 1] !== id);
        expect(new Set(order).size).toBe(order.length);
      }
    }
    expect(planRuns(findSuite('standard')).slice(0, 8).map(r => r.id)).toEqual(SCENES.map(s => `${s.id}/survey/dpr1`));
    expect(planRuns(findSuite('standard')).slice(8, 16).map(r => r.id)).toEqual(SCENES.map(s => `${s.id}/survey/native`));
    expect(planRuns(findSuite('gate'))).toHaveLength(2 * SCENES.length);
    expect(planRuns(findSuite('short')).map(r => r.id)).toEqual(['galaxy/survey/dpr1', 'galaxy/survey/native', 'galaxy/film/dpr1']);
    expect(planRuns(findSuite('full'))).toHaveLength(SCENES.length * OPTICS.length * CANVASES.length);
    expect(planRuns(findSuite('standard'))).toHaveLength(34);
    expect(() => findSuite('nope')).toThrow();
  });

  it('cuts a suite down to one case for profiling', () => {
    const one = restrictSuite(findSuite('standard'), {scenes: ['disc'], optics: ['hst'], canvases: ['native']});
    expect(one.id).toBe('standard');
    expect(planRuns(one).map(r => r.id)).toEqual(['disc/hst/native']);
    expect(one.overhead).toBeNull();
    expect(planRuns(restrictSuite(findSuite('gate'), {canvases: ['native']}))).toHaveLength(SCENES.length);
    expect(restrictSuite(findSuite('standard'), {}).overhead).toEqual(findSuite('standard').overhead);
  });

  it('estimates a suite from its pose counts', () => {
    const counts = () => ({flight: 180, hold: 120, reverse: 60});
    const standard = estimateDurationMs(findSuite('standard'), counts);
    expect(standard).toBeGreaterThan(34 * 6000);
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
    expect(report.runs.map(r => r.status)).toEqual(['ok', 'ok', 'ok']);
    const run = report.runs[0]!;
    expect(run.edits?.model.firstFrameMs).toBeGreaterThan(0);
    expect(run.load?.timedOut).toBe(false);
    const flight = run.phases.flight!;
    expect(flight.rendered).toBe(20);
    expect(flight.fps).toBeCloseTo(60, 0);
    expect(flight.fpsSummary.median).toBeCloseTo(60, 0);
    expect(flight.fpsSummary.worstHundredth).toBeCloseTo(60, 0);
    expect(flight.droppedFrames).toBe(0);
    expect(flight.gpu.coverage).toBe(1);
    expect(flight.gpu.passes?.cullSortRaster.p50).toBe(4);
    expect(run.partsMs?.cullSortRaster).toBe(4);
    expect(run.actual).toEqual({width: 640, height: 400});
    expect(run.stillLoading).toEqual([]);
    expect(run.address).toMatch(/^UnG /);
    // A converged hold draws nothing after the first refinement frames.
    const hold = run.phases.hold!;
    expect(hold.rendered).toBe(0);
    expect(hold.fps).toBeNull();
    expect(hold.fpsSummary).toEqual({median: null, worstHundredth: null});
    expect(hold.idleFraction).toBe(1);
    expect(hold.convergedMs).toBe(0);
    expect(hold.idleAfterMs).toBe(0);
    expect(flight.idleFraction).toBe(0);
    expect(flight.byKind.full.frames).toBe(20);
    expect(flight.byKind.full.cpuMs.p50).toBe(2);
    expect(flight.byKind.detector.frames).toBe(0);
    expect(flight.convergedMs).toBeNull();
    // The gate reads the survey flight of each scene at native size, with DPR 1 as a second line; the short suite covers one.
    expect(report.summary.gateDpr1).toMatchObject({canvas: 'dpr1', pass: null});
    expect(report.summary.gateDpr1.scenes.galaxy).toMatchObject({status: 'ok', frames: 19, pass: true});
    const gate = report.summary.gate;
    expect(gate).toMatchObject({phase: 'flight', optics: 'survey', canvas: 'native', budgetMs: 16.7, budgetRefreshes: 1});
    expect(gate.scenes.galaxy).toMatchObject({group: 'galaxy', status: 'ok', frames: 19, pass: true});
    expect(gate.scenes.galaxy!.intervalP95Ms).toBeCloseTo(1000 / 60, 3);
    expect(gate.scenes.disc).toMatchObject({status: 'not-run', pass: null});
    expect(gate.groups.galaxy).toMatchObject({missing: ['disc'], pass: null});
    expect(gate.groups.universe!.pass).toBeNull();
    expect(gate.pass).toBeNull();
    expect(run.frames?.rows.length).toBe(36);
    expect(report.profilingOverhead?.on.frames).toBeGreaterThan(0);
    expect(report.summary.heaviestPass).toBe('cullSortRaster');
    expect(progress.at(-1)).toBeLessThanOrEqual(1);
    // The report is plain JSON.
    expect(validateReport(JSON.parse(JSON.stringify(report)))).toEqual([]);
  });

  it('records skipped, failed and cancelled runs', async () => {
    const skipped = fixture({skip: 'galaxy'});
    const a = await runBenchmark(skipped.host, skipped.engine, {suite: findSuite('short')});
    expect(a.runs.map(r => r.status)).toEqual(['skipped', 'skipped', 'skipped']);
    expect(validateReport(a)).toEqual([]);

    const failing = fixture({failOn: 'galaxy'});
    const b = await runBenchmark(failing.host, failing.engine, {suite: findSuite('short')});
    expect(b.runs.every(r => r.status === 'failed')).toBe(true);
    expect(b.errors.length).toBeGreaterThan(0);
    expect(validateReport(b)).toEqual([]);

    const cancel = fixture();
    let calls = 0;
    const c = await runBenchmark(cancel.host, cancel.engine, {suite: findSuite('short'), cancelled: () => ++calls > 60});
    expect(c.cancelled).toBe(true);
    expect(c.completed).toBe(false);
    expect(c.runs).toHaveLength(3);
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

  it('reports how long a held camera keeps refining instead of a hold frame rate', async () => {
    // The last flight frame uses one of six refinement frames; the hold draws five more and then goes idle.
    const {host, engine} = fixture({holdRefine: 6});
    const report = await runBenchmark(host, engine, {suite: findSuite('short'), frames: false});
    expect(validateReport(report)).toEqual([]);
    const hold = report.runs[0]!.phases.hold!;
    expect(hold.fps).toBeNull();
    expect(hold.rendered).toBe(5);
    expect(hold.convergedMs).toBeCloseTo(4 * 1000 / 60, 2);
    expect(hold.idleAfterMs).toBeCloseTo(5 * 1000 / 60, 2);
    expect(hold.idleFraction).toBeCloseTo(5 / 10, 3);
    expect(hold.cpuMs.p50).toBe(2);
    expect(hold.byKind.full.frames).toBe(5);
  });

  it('gates each scene and group on the p50 and p95 flight frame interval', () => {
    const intervals = new Map<string, number[]>();
    const runs = SCENES.map(scene => {
      const id = `${scene.id}/survey/native`;
      // Galaxy misses every third frame; everything else holds 60 fps.
      intervals.set(id, Array.from({length: 30}, (_, i) => scene.id === 'galaxy' && i % 3 === 0 ? 33.3 : 16.6));
      return {id, scene: scene.id, group: scene.group, optics: 'survey', canvas: 'native', status: 'ok'} as unknown as RunRecord;
    });
    const g = gate(runs, intervals);
    expect(g.scenes.disc).toMatchObject({frames: 30, intervalP50Ms: 16.6, intervalP95Ms: 16.6, pass: true});
    expect(g.scenes.galaxy!.pass).toBe(false);
    expect(g.groups.galaxy).toMatchObject({scenes: ['disc', 'galaxy'], missing: [], pass: false});
    expect(g.groups.universe!.pass).toBe(true);
    expect(g.groups.system!.pass).toBe(true);
    expect(g.groups.surface!.pass).toBe(true);
    expect(g.pass).toBe(false);
    // A missing scene leaves its group and the gate undecided.
    const partial = gate(runs.filter(r => r.scene !== 'galaxy'), intervals);
    expect(partial.groups.galaxy).toMatchObject({missing: ['galaxy'], pass: null});
    expect(partial.pass).toBeNull();
    // The DPR 1 line reads only DPR 1 runs.
    expect(gate(runs, intervals, null, GATE_DPR1).scenes.disc!.status).toBe('not-run');
  });

  it('reads the DPR 1 run for the native gate on a DPR 1 display', () => {
    const dpr1 = {id: 'galaxy/survey/dpr1', scene: 'galaxy', group: 'galaxy', optics: 'survey', canvas: 'dpr1', status: 'ok'} as unknown as RunRecord;
    const native = {id: 'galaxy/survey/native', scene: 'galaxy', group: 'galaxy', optics: 'survey', canvas: 'native', status: 'skipped',
      reason: DUPLICATE_NATIVE} as unknown as RunRecord;
    const g = gate([dpr1, native], new Map([[dpr1.id, Array.from({length: 30}, () => 16.6)]]));
    expect(g.canvas).toBe('native');
    expect(g.scenes.galaxy).toMatchObject({status: 'ok', frames: 30, pass: true});
    const lost = {...native, status: 'skipped', reason: 'memory: too big'} as RunRecord;
    expect(gate([dpr1, lost], new Map([[dpr1.id, [16.6]]])).scenes.galaxy).toMatchObject({status: 'skipped', pass: null});
  });

  it('judges the gate in whole refresh periods when the refresh rate is known', () => {
    const run = {id: 'galaxy/survey/native', scene: 'galaxy', group: 'galaxy', optics: 'survey', canvas: 'native', status: 'ok'} as unknown as RunRecord;
    const check = (values: number[], refreshMs: number | null) =>
      gate([run], new Map([[run.id, values]]), refreshMs).scenes.galaxy!.pass;
    // Millisecond timer rounding at 60 Hz: raw p95 is 17 ms, yet every frame met vsync.
    const rounded = Array.from({length: 30}, (_, i) => i % 3 ? 17 : 16);
    expect(check(rounded, null)).toBe(false);
    expect(check(rounded, 1000 / 60)).toBe(true);
    expect(gate([run], new Map([[run.id, rounded]]), 1000 / 60).scenes.galaxy!.intervalP95Ms).toBe(17);
    // At 120 Hz the budget is two refreshes; three is a miss.
    expect(check(Array.from({length: 30}, () => 16.9), 1000 / 120)).toBe(true);
    expect(gate([run], new Map(), 1000 / 120).budgetRefreshes).toBe(2);
    expect(check(Array.from({length: 30}, (_, i) => i % 4 ? 16.7 : 25), 1000 / 120)).toBe(false);
    // One late frame in 30 stays under p95.
    expect(check(Array.from({length: 30}, (_, i) => i ? 16.7 : 33.3), 1000 / 60)).toBe(true);
  });

  // Two scenes at DPR 1 (640×400) and native (1280×800), without edits or the overhead block.
  const twoCanvas = {...findSuite('short'), id: 'short', overhead: null, edits: false,
    blocks: [{scenes: ['disc', 'galaxy'], optics: ['survey'], canvases: ['dpr1', 'native']}]};

  it('fails a run whose device is lost, skips larger canvases and carries on', async () => {
    const {host, engine} = fixture({lose: {area: 1280 * 800, recoverAfter: 10}});
    const report = await runBenchmark(host, engine, {suite: twoCanvas, recoveryWaitMs: 2000});
    expect(validateReport(report)).toEqual([]);
    expect(report.runs.map(r => [r.id, r.status])).toEqual([
      ['disc/survey/dpr1', 'ok'], ['galaxy/survey/dpr1', 'ok'], ['disc/survey/native', 'failed'], ['galaxy/survey/native', 'ok'],
    ]);
    expect(report.runs[2]!.reason).toBe('device lost: Graphics device lost');
    expect(report.runs[2]!.limit).toMatchObject({kind: 'deviceLost', peakBytes: 50e6 + 64 * 1280 * 800});
    // The pre-run estimate and the measured peak are reported apart.
    expect(report.runs[2]!.limit!.estimateBytes).toBeCloseTo(
      50e6 + 64 * 640 * 400 + 1.5 * 64 * (1280 * 800 - 640 * 400) + SWAPCHAIN_BYTES_PER_PIXEL * 1280 * 800, -1);
    // The next larger canvas runs one ladder step below the lost area.
    expect(report.runs[3]!.limit?.kind).toBe('ladder');
    expect(report.runs[3]!.limit?.detail).toMatch(/^ran at 960×600/);
    expect(report.summary.gate.scenes.galaxy).toMatchObject({status: 'ladder', pass: null});
    // The runner waits for the app to reconnect right after the lost run.
    expect(report.deviceEvents.map(e => [e.kind, e.run])).toEqual([['lost', 'disc/survey/native'], ['recovered', 'disc/survey/native']]);
    expect(report.completed).toBe(true);
    expect(report.aborted).toBeNull();
    // The lost run's frames never reach the gate; the DPR 1 line still has the scene.
    expect(report.summary.gate.scenes.disc!.status).toBe('failed');
    expect(report.summary.gateDpr1.scenes.disc!.status).toBe('ok');
  });

  it('ends the suite when no device returns, and resumes after a reload', async () => {
    const lost = fixture({lose: {area: 640 * 400, recoverAfter: null}});
    const checkpoints: BenchCheckpoint[] = [];
    const report = await runBenchmark(lost.host, lost.engine,
      {suite: twoCanvas, recoveryWaitMs: 1000, onCheckpoint: c => checkpoints.push(c)});
    expect(validateReport(report)).toEqual([]);
    expect(report.completed).toBe(false);
    expect(report.aborted).toBe('No graphics device: Graphics device lost');
    expect(report.runs.map(r => r.status)).toEqual(['failed', 'skipped', 'skipped', 'skipped']);
    expect(report.runs[1]!.reason).toMatch(/^not reached/);
    expect(report.deviceEvents.map(e => e.kind)).toEqual(['lost', 'unavailable']);
    expect(checkpoints.at(-1)!.nextRun).toBe(1);

    const resume = resumeFrom(report, checkpoints.at(-1));
    expect(resume).toMatchObject({nextRun: 1, reloads: 1, suite: 'short'});
    // The checkpoint survives JSON (sessionStorage).
    const fresh = fixture();
    const resumed = await runBenchmark(fresh.host, fresh.engine, {suite: twoCanvas, resume: JSON.parse(JSON.stringify(resume))});
    expect(validateReport(resumed)).toEqual([]);
    expect(resumed.createdAt).toBe(report.createdAt);
    expect(resumed.reloads).toBe(1);
    expect(resumed.runs.map(r => r.status)).toEqual(['failed', 'ok', 'skipped', 'skipped']);
    expect(resumed.runs[2]!.limit?.kind).toBe('deviceLost');
    expect(resumed.deviceEvents.map(e => e.kind)).toEqual(['lost', 'unavailable', 'resumed']);
    expect(resumed.completed).toBe(true);
  });

  it('records a run the page was ended during and moves on', async () => {
    const first = fixture();
    const checkpoints: BenchCheckpoint[] = [];
    await runBenchmark(first.host, first.engine, {suite: twoCanvas, onCheckpoint: c => checkpoints.push(c)});
    // The page died while drawing the second run: its checkpoint says the first is done.
    const saved = {...checkpoints[0]!, inProgress: 'galaxy/survey/dpr1', reloads: 1};
    const again = fixture();
    const report = await runBenchmark(again.host, again.engine, {suite: twoCanvas, resume: saved});
    expect(validateReport(report)).toEqual([]);
    expect(report.runs.map(r => [r.id, r.status])).toEqual([
      ['disc/survey/dpr1', 'ok'], ['galaxy/survey/dpr1', 'failed'], ['disc/survey/native', 'skipped'], ['galaxy/survey/native', 'skipped'],
    ]);
    expect(report.runs[1]!.reason).toBe('device lost: the page was ended during this run');
    // A survey loss at DPR 1 rules out survey on any larger canvas.
    expect(report.runs[2]!.limit?.kind).toBe('deviceLost');
    expect(report.deviceEvents.map(e => [e.kind, e.run])).toEqual([['resumed', null], ['lost', 'galaxy/survey/dpr1']]);
    expect(report.summary.gateDpr1.scenes.galaxy!.status).toBe('failed');
    expect(report.summary.gate.scenes.galaxy!.status).toBe('skipped');
  });

  it('ends at once when the browser refuses a new adapter, then resumes on the ladder after the reload', async () => {
    const lost = fixture({lose: {area: 1280 * 800, recoverAfter: null, gone: true}});
    const checkpoints: BenchCheckpoint[] = [];
    const report = await runBenchmark(lost.host, lost.engine, {suite: twoCanvas, onCheckpoint: c => checkpoints.push(c)});
    expect(validateReport(report)).toEqual([]);
    // No 20 s wait for a device that cannot come back.
    const events = report.deviceEvents;
    expect(events.map(e => e.kind)).toEqual(['lost', 'unavailable']);
    expect(events[1]!.t - events[0]!.t).toBeLessThan(200);
    expect(report.aborted).toMatch(/refuses a new graphics adapter/);
    expect(report.runs.map(r => r.status)).toEqual(['ok', 'ok', 'failed', 'skipped']);
    expect(report.runs[3]!.reason).toMatch(/^not reached/);
    // The device record was read before the loss.
    expect(report.device.adapter?.vendor).toBe('test');
    expect(checkpoints.at(-1)!.nextRun).toBe(3);

    const resume = resumeFrom(report, checkpoints.at(-1));
    expect(resume).toMatchObject({nextRun: 3, reloads: 1});
    const fresh = fixture({lose: {area: 1280 * 800, recoverAfter: null, gone: true}});
    const resumed = await runBenchmark(fresh.host, fresh.engine, {suite: twoCanvas, resume: JSON.parse(JSON.stringify(resume))});
    expect(validateReport(resumed)).toEqual([]);
    expect(resumed.completed).toBe(true);
    expect(resumed.runs.map(r => r.status)).toEqual(['ok', 'ok', 'failed', 'ok']);
    expect(resumed.runs[3]!.limit?.kind).toBe('ladder');
    expect(resumed.runs[2]!.actual).toEqual({width: 1280, height: 800});
    expect(resumed.deviceEvents.map(e => e.kind)).toEqual(['lost', 'unavailable', 'resumed']);
  });

  it('steps the canvas ladder down after each loss, then skips below the first step', async () => {
    expect(ladderArea(100, 1000)).toBeCloseTo(100 * LADDER_STEP ** 2);
    expect(ladderArea(100, 100 * LADDER_STEP ** 2)).toBeCloseTo(100 * LADDER_STEP);
    expect(ladderArea(100, 100 * LADDER_STEP)).toBeNull();
    const size = fitArea({width: 1280, height: 800}, 576000);
    expect(size).toEqual({width: 960, height: 600});
    // Lose every canvas of 500000 px or more: native (1024000), then its 576000 step; then no step is left.
    const {host, engine} = fixture({lose: {area: 500000, recoverAfter: 3, repeat: true}});
    const suite = {...twoCanvas, blocks: [{scenes: ['disc', 'galaxy', 'cluster', 'merger'], optics: ['survey'], canvases: ['dpr1', 'native']}]};
    const report = await runBenchmark(host, engine, {suite, recoveryWaitMs: 2000});
    expect(validateReport(report)).toEqual([]);
    const native = report.runs.filter(r => r.canvas === 'native');
    expect(native.map(r => [r.status, r.limit?.kind])).toEqual([
      ['failed', 'deviceLost'], ['failed', 'deviceLost'], ['skipped', 'deviceLost'], ['skipped', 'deviceLost'],
    ]);
    expect(native[1]!.actual).toEqual({width: 960, height: 600});
    expect(report.deviceEvents.filter(e => e.kind === 'lost').map(e => e.run)).toEqual(['disc/survey/native', 'galaxy/survey/native']);
  });

  it('skips a native run whose memory estimate exceeds the budget', async () => {
    const {host, engine} = fixture({budgetBytes: 100e6});
    const report = await runBenchmark(host, engine, {suite: twoCanvas});
    expect(validateReport(report)).toEqual([]);
    expect(report.memoryBudget).toMatchObject({budgetBytes: 100e6, baseBytes: 50e6 + 64 * 640 * 400, perPixelBytes: 64});
    const native = report.runs.filter(r => r.canvas === 'native');
    expect(native.map(r => r.status)).toEqual(['skipped', 'skipped']);
    expect(native[0]!.limit).toMatchObject({kind: 'memory', budgetBytes: 100e6});
    expect(native[0]!.limit!.estimateBytes).toBeCloseTo(
      50e6 + 64 * 640 * 400 + 1.5 * 64 * (1280 * 800 - 640 * 400) + SWAPCHAIN_BYTES_PER_PIXEL * 1280 * 800, -1);
    expect(native[0]!.reason).toMatch(/^memory: estimated \d+ MB/);
    // With room, the same runs go ahead.
    const roomy = fixture({budgetBytes: 1e9});
    const ok = await runBenchmark(roomy.host, roomy.engine, {suite: twoCanvas});
    expect(ok.runs.every(r => r.status === 'ok')).toBe(true);
  });

  it('skips a native run on mobile when its projected GPU time is too long', async () => {
    const {host, engine} = fixture({mobile: true, cost: 500});
    const report = await runBenchmark(host, engine, {suite: twoCanvas});
    const native = report.runs.filter(r => r.canvas === 'native');
    expect(native.map(r => r.limit?.kind)).toEqual(['gpuTime', 'gpuTime']);
    expect(native[0]!.reason).toMatch(/projected 2000 ms/);
    const desktop = fixture({cost: 500});
    const all = await runBenchmark(desktop.host, desktop.engine, {suite: twoCanvas});
    expect(all.runs.every(r => r.status === 'ok')).toBe(true);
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
      expect(errors).toContain(`$.schemaVersion: expected ${BENCH_SCHEMA_VERSION}`);
      expect(errors).toContain('$.device: missing');
      expect(errors).toContain('$.runs[0].phases.flight.intervalMs: percentiles out of order');
      expect(errors.some(e => e.startsWith('$.runs[0].status'))).toBe(true);
    });
  });
});

// The benchmark state machine. It drives the renderer through two small
// interfaces and never touches the DOM, so a native build can supply its own
// host (clock, display callbacks, device record) and engine adapter and emit
// the same report. src/bench/browser-host.ts and session-engine.ts are the
// web implementations.

import type { GpuPassTimingsMs } from '../photometric/renderer';
import {
  BENCH_SCHEMA, BENCH_SCHEMA_VERSION,
  type BenchmarkReport, type BuildRecord, type DeviceRecord, type EditTiming, type FrameTable, type GateRecord,
  type KindSummary, type OverheadRecord, type OverheadSide, type PhaseSummary, type QualityRecord, type RunRecord,
} from './schema';
import {
  GATE, POSE_RATE_HZ, SCENARIO_SET_VERSION, SCENES, planRuns,
  type BenchCanvas, type BenchOptics, type BenchScene, type BenchSuite, type PlannedRun,
} from './scenarios';
import {
  PASS_BUCKETS, distribution, droppedFrames, missedRefreshes, onTimeFraction, passBuckets, refreshPeriodMs, round3,
  type Dist, type PassBucket,
} from './stats';

/** Platform services. */
export interface BenchHost {
  /** Monotonic milliseconds. */
  now(): number;
  /** Resolves at the next display callback with its timestamp (ms, same clock as now()). */
  nextFrame(): Promise<number>;
  /** The page or window is not visible, so callbacks are throttled. */
  hidden(): boolean;
  device(): DeviceRecord;
  build(): BuildRecord;
  /** Logical (CSS) size of the view and its device pixel ratio. */
  view(): {width: number; height: number; dpr: number};
}

export type FrameKind = 'full' | 'detector' | 'coalesced' | 'idle';

export interface EngineFrame {
  /** The engine had something to draw (camera or scene change, refinement, adaptation). */
  wanted: boolean;
  /** A frame was submitted. Wanted but not rendered means the GPU queue was full or the catalogue was not ready. */
  rendered: boolean;
  detectorOnly: boolean;
  /** Wall time of the engine's frame call. */
  cpuMs: number;
  /** The renderer's own CPU stage total. */
  renderCpuMs: number | null;
  activeSplats: number | null;
  /** Timestamp results for this submission, when profiling recorded it. */
  gpu?: Promise<GpuPassTimingsMs | undefined>;
  /** Queue completion of this submission. */
  done?: Promise<unknown>;
  /** Content is still converging (LOD spawns, dust mean, star fade-in). */
  refining: boolean;
}

export interface PathFrame<Pose = unknown> {
  pose: Pose;
  phase: 'flight' | 'hold' | 'reverse';
}

/** The renderer as the runner sees it. */
export interface BenchEngine<Pose = unknown> {
  readonly backend: string;
  ok(): boolean;
  /** Take over the frame loop and snapshot the user's scene, camera, instrument and size. */
  begin(): unknown;
  /** Restore that snapshot and hand the frame loop back. */
  end(state: unknown): void;
  /** Load a scene; returns a reason when the engine cannot run it. */
  loadScene(scene: BenchScene): string | null;
  setOptics(optics: BenchOptics): void;
  setCanvas(width: number, height: number): void;
  actualSize(): {width: number; height: number} | null;
  /** Move to the scene's start pose and return its scripted flight. */
  path(scene: BenchScene): PathFrame<Pose>[];
  /** Pose counts per phase, without moving the camera (for estimates). */
  poseCounts(scene: BenchScene): {flight: number; hold: number; reverse: number};
  setPose(pose: Pose): void;
  edit(kind: 'model' | 'detector', apply: boolean): void;
  frame(now: number): EngineFrame;
  setProfiling(on: boolean): void;
  readonly timestampQuery: boolean;
  memory(): {liveBytes: number; peakBytes: number} | null;
  resetPeak(): void;
  quality(): QualityRecord;
  boot(): {firstFrameMs: number | null; settledMs: number | null};
}

export interface BenchProgress {
  run: number;
  runs: number;
  runId: string;
  stage: string;
  fraction: number;
  elapsedMs: number;
  remainingMs: number;
}

export interface RunnerOptions {
  suite: BenchSuite;
  cancelled?: () => boolean;
  onProgress?: (progress: BenchProgress) => void;
  /** Keep per-frame rows in the report (default true). */
  frames?: boolean;
  createdAt?: string;
}

// Allowances for the estimate, before measurements refine it.
const SCENE_LOAD_MS = 4000;
const RUN_SETUP_MS = 1500;
const EDIT_MS = 3000;

function truncate(counts: {flight: number; hold: number; reverse: number}, suite: BenchSuite) {
  const max = suite.maxPoses;
  return max ? {flight: Math.min(counts.flight, max.flight), hold: Math.min(counts.hold, max.hold),
    reverse: Math.min(counts.reverse, max.reverse)} : counts;
}

/** Estimated wall time of a suite at the pose rate, with allowances for loads and edits. */
export function estimateDurationMs(suite: BenchSuite, poseCounts: (scene: BenchScene) => {flight: number; hold: number; reverse: number}): number {
  const runs = planRuns(suite);
  let ms = 0;
  let scene = '';
  for (const run of runs) {
    if (run.scene.id !== scene) {
      scene = run.scene.id;
      ms += SCENE_LOAD_MS + (suite.edits ? 2 * EDIT_MS : 0);
    }
    const c = truncate(poseCounts(run.scene), suite);
    ms += RUN_SETUP_MS + (c.flight + c.hold + c.reverse) * 1000 / POSE_RATE_HZ;
  }
  if (suite.overhead) ms += SCENE_LOAD_MS + suite.overhead.blockFrames * suite.overhead.blocks * 1000 / 60;
  return Math.round(ms);
}

interface Row {
  t: number;
  phase: string;
  pose: number;
  kind: FrameKind;
  intervalMs: number | null;
  cpuMs: number;
  renderCpuMs: number | null;
  submitToDoneMs: number | null;
  gpu: GpuPassTimingsMs | null;
  activeSplats: number | null;
  /** A rendered frame left work to refine on later frames. */
  refining: boolean | null;
}

const FRAME_COLUMNS = ['t', 'phase', 'pose', 'kind', 'intervalMs', 'cpuMs', 'renderCpuMs', 'submitToDoneMs',
  'gpuSpanMs', ...PASS_BUCKETS.map(b => b + 'Ms'), 'activeSplats', 'refining'];

class Cancelled extends Error {}

export class BenchmarkRunner {
  private readonly errors: string[] = [];
  private refreshMs: number | null = null;
  private interrupted = false;
  private started = 0;
  private estimate = 0;
  private estimateDone = 0;
  private pending: Promise<unknown>[] = [];

  constructor(private readonly host: BenchHost, private readonly engine: BenchEngine, private readonly options: RunnerOptions) {}

  private get suite() { return this.options.suite; }

  private check() {
    if (this.options.cancelled?.()) throw new Cancelled('Cancelled');
  }

  private async tick(): Promise<number> {
    this.check();
    const now = await this.host.nextFrame();
    if (this.host.hidden()) this.interrupted = true;
    this.check();
    return now;
  }

  private progress(run: number, runs: PlannedRun[], stage: string, partial: number) {
    const elapsed = this.host.now() - this.started;
    const done = this.estimateDone + partial;
    const fraction = Math.min(1, done / Math.max(1, this.estimate));
    // Scale the remaining estimate by how the measured time compares with it so far.
    const pace = done > 0 ? Math.min(4, Math.max(.5, elapsed / done)) : 1;
    this.options.onProgress?.({
      run, runs: runs.length, runId: runs[run]?.id ?? '', stage, fraction,
      elapsedMs: elapsed, remainingMs: Math.max(0, (this.estimate - done) * pace),
    });
  }

  /** Track one submission's queue completion and timestamps into its row. */
  private observe(frame: EngineFrame, row: Row, submitted: number) {
    if (frame.done) this.pending.push(frame.done.then(() => { row.submitToDoneMs = round3(this.host.now() - submitted); }, () => {}));
    if (frame.gpu) this.pending.push(frame.gpu.then(g => { row.gpu = g ?? null; }, () => {}));
  }

  private async drain() {
    const pending = this.pending;
    this.pending = [];
    // A lost device may never settle its promises.
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([Promise.all(pending), new Promise(resolve => { timer = setTimeout(resolve, 5000); })]);
    clearTimeout(timer);
  }

  /** Callbacks until the first submitted frame completes and until the engine has nothing left to draw. */
  private async settle(start: number, timeoutMs: number): Promise<EditTiming & {idleMs: number | null}> {
    let firstFrameMs: number | null = null;
    let settledMs: number | null = null;
    let first: Promise<unknown> | undefined;
    for (;;) {
      const now = await this.tick();
      if (now - start > timeoutMs) break;
      const frame = this.engine.frame(now);
      if (frame.rendered && !first) {
        first = (frame.done ?? Promise.resolve()).then(() => { firstFrameMs = round3(this.host.now() - start); });
      }
      if (frame.rendered && !frame.refining && settledMs === null) settledMs = round3(this.host.now() - start);
      if (!frame.wanted && first) {
        await first;
        return {firstFrameMs, settledMs: settledMs ?? round3(now - start), timedOut: false, idleMs: round3(now - start)};
      }
    }
    if (first) await Promise.race([first, new Promise(resolve => setTimeout(resolve, 1000))]);
    return {firstFrameMs, settledMs, timedOut: true, idleMs: null};
  }

  private async measureRefresh() {
    const intervals: number[] = [];
    let prev = await this.tick();
    for (let i = 0; i < 40; i++) {
      const now = await this.tick();
      intervals.push(now - prev);
      prev = now;
    }
    this.refreshMs = refreshPeriodMs(intervals);
  }

  private canvasSize(canvas: BenchCanvas) {
    const view = this.host.view();
    const scale = canvas.scale === 'native' ? view.dpr : 1;
    return {width: Math.max(256, Math.round(view.width * scale)), height: Math.max(256, Math.round(view.height * scale))};
  }

  private async flight(path: PathFrame[], rows: Row[], record: RunRecord) {
    const sequence = this.phases(path);
    const period = 1000 / POSE_RATE_HZ;
    let start = -1;
    let end = 0;
    let last = -1;
    let prevRendered: number | null = null;
    const skipped: Record<string, number> = {};
    for (;;) {
      const now = await this.tick();
      if (start < 0) start = now;
      const index = Math.floor((now - start) / period + 1e-6);
      if (index >= sequence.length) {
        end = now - start;
        break;
      }
      const step = sequence[index]!;
      if (index > last + 1) {
        for (let k = last + 1; k < index; k++) skipped[sequence[k]!.phase] = (skipped[sequence[k]!.phase] ?? 0) + 1;
      }
      if (index !== last) this.engine.setPose(step.pose);
      last = index;
      const submitted = this.host.now();
      const frame = this.engine.frame(now);
      const kind: FrameKind = frame.rendered ? frame.detectorOnly ? 'detector' : 'full' : frame.wanted ? 'coalesced' : 'idle';
      const row: Row = {
        t: round3(now - start), phase: step.phase, pose: index, kind,
        intervalMs: frame.rendered && prevRendered !== null ? round3(now - prevRendered) : null,
        cpuMs: round3(frame.cpuMs), renderCpuMs: frame.renderCpuMs === null ? null : round3(frame.renderCpuMs),
        submitToDoneMs: null, gpu: null, activeSplats: frame.activeSplats,
        refining: frame.rendered ? frame.refining : null,
      };
      if (frame.rendered) {
        prevRendered = now;
        this.observe(frame, row, submitted);
      } else if (!frame.wanted) {
        // Nothing to draw is not a late frame.
        prevRendered = null;
      }
      rows.push(row);
      if (index % 15 === 0) this.progress(this.runIndex, this.plan, `${record.id} · ${step.phase}`, index * period);
    }
    await this.drain();
    for (const phase of ['flight', 'hold', 'reverse'] as const) {
      const phaseRows = rows.filter(r => r.phase === phase);
      // A slow device can skip a whole phase. A phase lasts until the next
      // phase's first callback, or the end of the flight.
      if (!phaseRows.length) continue;
      const next = rows.find(r => r.t > phaseRows.at(-1)!.t && r.phase !== phase);
      record.phases[phase] = this.summarise(phaseRows, skipped[phase] ?? 0, (next?.t ?? end) - phaseRows[0]!.t, phase === 'hold');
    }
    const intervals = rows.filter(r => r.phase === 'flight' && r.intervalMs !== null).map(r => r.intervalMs!);
    this.flightIntervals.set(record.id, intervals);
  }

  /** Flight frame intervals per run id, for the gate. */
  private readonly flightIntervals = new Map<string, number[]>();

  private phases(path: PathFrame[]): PathFrame[] {
    const max = this.suite.maxPoses;
    if (!max) return path;
    return (['flight', 'hold', 'reverse'] as const).flatMap(phase => path.filter(p => p.phase === phase).slice(0, max[phase]));
  }

  /**
   * fps is rendered frames per second of phase wall time (first callback of
   * the phase to the first callback of the next phase, or the end of the
   * flight). A held camera draws only to refine and then goes idle, so the
   * hold reports convergence and idle time instead of a frame rate.
   */
  private summarise(rows: Row[], posesSkipped: number, wallMs: number, hold = false): PhaseSummary {
    const rendered = rows.filter(r => r.kind === 'full' || r.kind === 'detector');
    const t0 = rows[0]?.t ?? 0;
    const idle = rows.find(r => r.kind === 'idle');
    const converged = rows.find(r => r.kind === 'idle' || r.refining === false);
    const intervals = rendered.map(r => r.intervalMs).filter((x): x is number => x !== null);
    const timed = rendered.filter(r => r.gpu);
    const passes = timed.length ? Object.fromEntries(PASS_BUCKETS.map(b =>
      [b, distribution(timed.map(r => passBuckets(r.gpu!)[b]))])) as Record<PassBucket, Dist> : null;
    return {
      callbacks: rows.length,
      rendered: rendered.length,
      detectorOnly: rendered.filter(r => r.kind === 'detector').length,
      coalesced: rows.filter(r => r.kind === 'coalesced').length,
      posesSkipped,
      wallMs: round3(wallMs),
      fps: hold ? null : wallMs > 0 ? round3(rendered.length * 1000 / wallMs) : 0,
      idleFraction: rows.length ? round3(rows.filter(r => r.kind === 'idle').length / rows.length) : 0,
      convergedMs: hold && converged ? round3(converged.t - t0) : null,
      idleAfterMs: hold && idle ? round3(idle.t - t0) : null,
      onTimeFraction: onTimeFraction(intervals, this.refreshMs),
      droppedFrames: droppedFrames(intervals, this.refreshMs),
      intervalMs: distribution(intervals),
      cpuMs: distribution(rendered.map(r => r.cpuMs)),
      renderCpuMs: distribution(rendered.map(r => r.renderCpuMs ?? NaN)),
      submitToDoneMs: distribution(rendered.map(r => r.submitToDoneMs ?? NaN)),
      gpu: {
        coverage: rendered.length ? round3(timed.length / rendered.length) : 0,
        spanMs: timed.length ? distribution(timed.map(r => r.gpu!.gpuSpanMs)) : null,
        passes,
      },
      byKind: {full: byKind(rows, 'full'), detector: byKind(rows, 'detector')},
    };
  }

  private table(rows: Row[]): FrameTable {
    return {
      columns: FRAME_COLUMNS,
      rows: rows.map(r => {
        const b = r.gpu ? passBuckets(r.gpu) : null;
        return [r.t, r.phase, r.pose, r.kind, r.intervalMs, r.cpuMs, r.renderCpuMs, r.submitToDoneMs,
          r.gpu ? round3(r.gpu.gpuSpanMs) : null, ...PASS_BUCKETS.map(k => b ? round3(b[k]) : null), r.activeSplats,
          r.refining === null ? null : Number(r.refining)];
      }),
    };
  }

  private async overhead(): Promise<OverheadRecord | null> {
    const spec = this.suite.overhead;
    if (!spec || this.engine.backend !== 'webgpu') return null;
    const scene = this.plan.find(r => r.scene.id === spec.scene)?.scene;
    const canvas = this.plan.find(r => r.canvas.id === spec.canvas)?.canvas;
    if (!scene || !canvas) return null;
    if (this.engine.loadScene(scene)) return null;
    const survey = this.plan.find(r => r.optics.id === 'survey')?.optics;
    if (survey) this.engine.setOptics(survey);
    const size = this.canvasSize(canvas);
    this.engine.setCanvas(size.width, size.height);
    const flight = this.engine.path(scene).filter(p => p.phase === 'flight');
    await this.settle(this.host.now(), this.suite.settleTimeoutMs);
    const sides: Record<'on' | 'off', Row[]> = {on: [], off: []};
    let pose = 0;
    for (let block = 0; block < spec.blocks; block++) {
      const on = block % 2 === 0;
      this.engine.setProfiling(on);
      let prev: number | null = null;
      for (let i = 0; i < spec.blockFrames; i++) {
        const now = await this.tick();
        this.engine.setPose(flight[pose++ % flight.length]!.pose);
        const submitted = this.host.now();
        const frame = this.engine.frame(now);
        // The first frames of a block warm the switched path.
        const row: Row = {t: now, phase: on ? 'on' : 'off', pose, kind: frame.rendered ? 'full' : 'coalesced',
          intervalMs: frame.rendered && prev !== null ? now - prev : null, cpuMs: frame.cpuMs,
          renderCpuMs: frame.renderCpuMs, submitToDoneMs: null, gpu: null, activeSplats: null, refining: null};
        if (frame.rendered) {
          prev = now;
          this.observe(frame, row, submitted);
          if (i >= 8) sides[on ? 'on' : 'off'].push(row);
        }
        if (i % 15 === 0) this.progress(this.plan.length, this.plan, 'profiling overhead',
          (block * spec.blockFrames + i) * 1000 / 60);
      }
      await this.drain();
    }
    this.engine.setProfiling(true);
    const side = (rows: Row[]): OverheadSide => ({
      frames: rows.length,
      cpuMs: distribution(rows.map(r => r.cpuMs)),
      intervalMs: distribution(rows.map(r => r.intervalMs ?? NaN)),
      submitToDoneMs: distribution(rows.map(r => r.submitToDoneMs ?? NaN)),
    });
    const on = side(sides.on), off = side(sides.off);
    return {
      scene: scene.id, canvas: canvas.id, timestampQuery: this.engine.timestampQuery, on, off,
      delta: {
        cpuP50Ms: round3(on.cpuMs.p50 - off.cpuMs.p50),
        intervalP50Ms: round3(on.intervalMs.p50 - off.intervalMs.p50),
        submitToDoneP50Ms: round3(on.submitToDoneMs.p50 - off.submitToDoneMs.p50),
      },
    };
  }

  private plan: PlannedRun[] = [];
  private runIndex = 0;

  private emptyRun(run: PlannedRun, status: RunRecord['status'], reason: string | null): RunRecord {
    return {
      id: run.id, scene: run.scene.id, group: run.scene.group, optics: run.optics.id, canvas: run.canvas.id,
      status, reason, requested: this.canvasSize(run.canvas), actual: null, load: null, edits: null,
      phases: {}, peakTrackedBytes: null, frames: null,
    };
  }

  async run(): Promise<BenchmarkReport> {
    const {host, engine, suite} = this;
    this.started = host.now();
    this.plan = planRuns(suite);
    this.estimate = estimateDurationMs(suite, s => engine.poseCounts(s));
    const createdAt = this.options.createdAt ?? new Date().toISOString();
    const state = engine.begin();
    const quality = engine.quality();
    const runs: RunRecord[] = [];
    let cancelled = false;
    let overhead: OverheadRecord | null = null;
    const view = host.view();
    // Native and DPR 1 coincide on a DPR 1 display: run that size once.
    const duplicateNative = view.dpr === 1;
    engine.setProfiling(true);
    try {
      this.progress(0, this.plan, 'measuring the display', 0);
      await this.measureRefresh();
      let loaded: string | null = null;
      let skipReason: string | null = null;
      for (this.runIndex = 0; this.runIndex < this.plan.length; this.runIndex++) {
        const run = this.plan[this.runIndex]!;
        const counts = truncate(engine.poseCounts(run.scene), suite);
        const runMs = RUN_SETUP_MS + (counts.flight + counts.hold + counts.reverse) * 1000 / POSE_RATE_HZ;
        if (this.options.cancelled?.()) {
          cancelled = true;
          runs.push(this.emptyRun(run, 'cancelled', 'Cancelled'));
          continue;
        }
        const firstOfScene = loaded !== run.scene.id;
        if (firstOfScene) this.estimateDone += SCENE_LOAD_MS + (suite.edits ? 2 * EDIT_MS : 0);
        if (duplicateNative && run.canvas.scale === 'native') {
          runs.push(this.emptyRun(run, 'skipped', 'devicePixelRatio is 1, so native is the dpr1 run'));
          this.estimateDone += runMs;
          continue;
        }
        const record = this.emptyRun(run, 'ok', null);
        try {
          if (!engine.ok()) throw new Error('Graphics device unavailable');
          const start = host.now();
          if (firstOfScene) {
            loaded = run.scene.id;
            skipReason = engine.loadScene(run.scene);
          }
          if (skipReason) {
            runs.push({...record, status: 'skipped', reason: skipReason});
            this.estimateDone += runMs;
            continue;
          }
          this.progress(this.runIndex, this.plan, `${run.id} · loading`, 0);
          engine.setOptics(run.optics);
          engine.setCanvas(record.requested.width, record.requested.height);
          const path = engine.path(run.scene);
          engine.resetPeak();
          const load = await this.settle(start, suite.settleTimeoutMs);
          record.load = {firstFrameMs: load.firstFrameMs, settledMs: load.settledMs, timedOut: load.timedOut};
          if (firstOfScene && suite.edits) {
            const edit = async (kind: 'model' | 'detector') => {
              const t = host.now();
              engine.edit(kind, true);
              const timing = await this.settle(t, suite.settleTimeoutMs);
              engine.edit(kind, false);
              await this.settle(host.now(), suite.settleTimeoutMs);
              return {firstFrameMs: timing.firstFrameMs, settledMs: timing.settledMs, timedOut: timing.timedOut};
            };
            record.edits = {model: await edit('model'), detector: await edit('detector')};
          }
          record.actual = engine.actualSize();
          const rows: Row[] = [];
          await this.flight(path, rows, record);
          record.peakTrackedBytes = engine.memory()?.peakBytes ?? null;
          if (this.options.frames !== false) record.frames = this.table(rows);
        } catch (error) {
          if (error instanceof Cancelled) {
            cancelled = true;
            runs.push({...record, status: 'cancelled', reason: 'Cancelled'});
            continue;
          }
          const message = error instanceof Error ? error.message : String(error);
          this.errors.push(`${run.id}: ${message}`);
          runs.push({...record, status: 'failed', reason: message});
          this.estimateDone += runMs;
          continue;
        }
        runs.push(record);
        this.estimateDone += runMs;
      }
      if (!cancelled) {
        try {
          overhead = await this.overhead();
        } catch (error) {
          if (error instanceof Cancelled) cancelled = true;
          else this.errors.push(`overhead: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    } catch (error) {
      if (error instanceof Cancelled) cancelled = true;
      else this.errors.push(error instanceof Error ? error.message : String(error));
    } finally {
      await this.drain();
      engine.setProfiling(false);
      try {
        engine.end(state);
      } catch (error) {
        this.errors.push(`restore: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    // Runs never reached after a cancel.
    for (const run of this.plan.slice(runs.length)) runs.push(this.emptyRun(run, 'cancelled', 'Cancelled'));
    const device = host.device();
    device.refreshHz = this.refreshMs ? round3(1000 / this.refreshMs) : null;
    const memory = engine.memory();
    return {
      schema: BENCH_SCHEMA,
      schemaVersion: BENCH_SCHEMA_VERSION,
      scenarioSetVersion: SCENARIO_SET_VERSION,
      suite: suite.id,
      createdAt,
      durationMs: round3(host.now() - this.started),
      completed: !cancelled && runs.every(r => r.status !== 'cancelled'),
      cancelled,
      interrupted: this.interrupted,
      build: host.build(),
      device,
      quality,
      qualityTiers: null,
      boot: engine.boot(),
      memory: {peakTrackedBytes: memory?.peakBytes ?? null, liveTrackedBytes: memory?.liveBytes ?? null},
      profilingOverhead: overhead,
      runs,
      summary: {...summarise(runs), gate: gate(runs, this.flightIntervals, this.refreshMs)},
      errors: this.errors,
    };
  }
}

function byKind(rows: Row[], kind: FrameKind): KindSummary {
  const k = rows.filter(r => r.kind === kind);
  return {
    frames: k.length,
    cpuMs: distribution(k.map(r => r.cpuMs)),
    submitToDoneMs: distribution(k.map(r => r.submitToDoneMs ?? NaN)),
    gpuSpanMs: distribution(k.map(r => r.gpu?.gpuSpanMs ?? NaN)),
  };
}

/**
 * The frame-rate gate: flight phase, survey optics, DPR 1 canvas (the app
 * draws at CSS pixels), per scene and per scene group. A scene passes when
 * its p50 and p95 flight frame intervals are within the budget; a group
 * passes when every one of its scenes ran and the pooled intervals pass.
 */
export function gate(runs: RunRecord[], intervals: ReadonlyMap<string, number[]>, refreshMs: number | null = null): GateRecord {
  const {phase, optics, canvas, budgetMs} = GATE;
  const scenes: GateRecord['scenes'] = {};
  const groups: GateRecord['groups'] = {};
  const pooled = new Map<string, number[]>();
  // With a measured refresh, count whole refresh periods so timer jitter or
  // millisecond rounding around a met vsync never fails a frame. The budget
  // is one period at 60 Hz, two at 120 Hz.
  const periods = refreshMs ? Math.max(1, Math.floor(budgetMs / refreshMs + .05)) : 0;
  const within = (values: number[]) => {
    const d = refreshMs ? distribution(values.map(x => missedRefreshes(x, refreshMs) + 1)) : distribution(values);
    const limit = refreshMs ? periods : budgetMs;
    return d.n > 0 && d.p50 <= limit && d.p95 <= limit;
  };
  for (const scene of SCENES) {
    const run = runs.find(r => r.scene === scene.id && r.optics === optics && r.canvas === canvas);
    const values = run?.status === 'ok' ? intervals.get(run.id) ?? [] : [];
    const d = distribution(values);
    const measured = run?.status === 'ok' && d.n > 0;
    scenes[scene.id] = {
      group: scene.group, status: run?.status ?? 'not-run', frames: d.n,
      intervalP50Ms: measured ? d.p50 : null, intervalP95Ms: measured ? d.p95 : null,
      pass: measured ? within(values) : null,
    };
    if (!pooled.has(scene.group)) pooled.set(scene.group, []);
    pooled.get(scene.group)!.push(...(measured ? values : []));
    groups[scene.group] ??= {scenes: [], missing: [], frames: 0, intervalP50Ms: null, intervalP95Ms: null, pass: null};
    groups[scene.group]!.scenes.push(scene.id);
    if (!measured) groups[scene.group]!.missing.push(scene.id);
  }
  for (const [group, values] of pooled) {
    const g = groups[group]!;
    const d = distribution(values);
    g.frames = d.n;
    if (d.n) {
      g.intervalP50Ms = d.p50;
      g.intervalP95Ms = d.p95;
    }
    // A group with an unmeasured scene is not a pass, but its own numbers still fail it.
    const pass = within(values);
    g.pass = g.missing.length ? (d.n && !pass ? false : null) : pass;
  }
  const verdicts = Object.values(groups).map(g => g.pass);
  return {
    phase, optics, canvas, budgetMs, budgetRefreshes: periods || null,
    scenes, groups,
    pass: verdicts.includes(false) ? false : verdicts.every(v => v === true) ? true : null,
  };
}

export function summarise(runs: RunRecord[]): Omit<BenchmarkReport['summary'], 'gate'> {
  const ok = runs.filter(r => r.status === 'ok');
  const groups: Record<string, number | null> = {};
  for (const group of new Set(runs.map(r => r.group))) {
    const fps = ok.filter(r => r.group === group && r.phases.flight).map(r => r.phases.flight!.fps).filter((f): f is number => f !== null);
    groups[group] = fps.length ? distribution(fps).p50 : null;
  }
  const totals = new Map<string, number>();
  for (const r of ok) {
    const passes = r.phases.flight?.gpu.passes;
    if (passes) for (const b of PASS_BUCKETS) totals.set(b, (totals.get(b) ?? 0) + passes[b].p50);
  }
  let heaviest: string | null = null;
  for (const [b, total] of totals) if (total > 0 && (heaviest === null || total > totals.get(heaviest)!)) heaviest = b;
  return {
    runs: runs.length,
    ok: ok.length,
    skipped: runs.filter(r => r.status === 'skipped').length,
    failed: runs.filter(r => r.status === 'failed').length,
    flightFpsByGroup: groups,
    heaviestPass: heaviest,
  };
}

export function runBenchmark(host: BenchHost, engine: BenchEngine, options: RunnerOptions): Promise<BenchmarkReport> {
  return new BenchmarkRunner(host, engine, options).run();
}

// The benchmark state machine. It drives the renderer through two small
// interfaces and never touches the DOM, so a native build can supply its own
// host (clock, display callbacks, device record) and engine adapter and emit
// the same report. src/bench/browser-host.ts and session-engine.ts are the
// web implementations.

import type { GpuPassTimingsMs } from '../photometric/renderer';
import {
  BENCH_SCHEMA, BENCH_SCHEMA_VERSION,
  type BenchmarkReport, type BuildRecord, type DeviceRecord, type EditTiming, type FrameTable, type GateRecord,
  type DeviceEvent, type KindSummary, type MemoryBudget, type OverheadRecord, type OverheadSide, type PhaseSummary, type QualityRecord, type RunLimit, type RunRecord,
} from './schema';
import {
  GATE, GATE_DPR1, POSE_RATE_HZ, SCENARIO_SET_VERSION, SCENES, planRuns,
  type BenchCanvas, type BenchOptics, type BenchScene, type BenchSuite, type GateSpec, type PlannedRun,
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
  /** The tracked-GPU-memory budget for runs on this device; calibration fields are filled by the runner. */
  memoryBudget(): Omit<MemoryBudget, 'baseBytes' | 'perPixelBytes'>;
}

export interface GpuStatus {
  /** A device is ready for frames. */
  ok: boolean;
  /** Device rebuilds so far (each loss or failure counts once). */
  recoveries: number;
  /** The last loss or failure message. */
  reason: string | null;
  /** The message that ended the last working device (the browser's loss reason), when it differs from a later reconnect error. */
  lossReason?: string | null;
  /** The browser refuses new adapters on this page (WebKit after a loss): only a reload brings a device back. */
  unavailable?: boolean;
  /** Restarts of the star generation worker so far, and the last one's reason. */
  workerRestarts?: number;
  workerReason?: string | null;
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
  gpuStatus(): GpuStatus;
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
  /** Ask the browser for a graphics device once more. False while the app itself still asks: that is no new try. */
  askAgain?(): boolean;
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
  /** Continue a suite from a checkpoint taken before a page reload. */
  resume?: BenchCheckpoint;
  /** Called after every finished run with the state needed to resume after a reload. */
  onCheckpoint?: (checkpoint: BenchCheckpoint) => void;
  /** Called when a run starts drawing, so a page ended during it can skip it on reload. */
  onRunStart?: (runId: string) => void;
  /** The last errors and warnings of the console, for the report. */
  consoleErrors?: () => string[];
  /** How long to wait for the app to reconnect a lost device before giving up (default 20 s). */
  recoveryWaitMs?: number;
  /** End at once with this reason: the remaining runs are recorded as not reached. */
  abortReason?: string;
}

/** Everything a reloaded page needs to continue a suite. Plain JSON. */
export interface BenchCheckpoint {
  schemaVersion: number;
  suite: string;
  createdAt: string;
  elapsedMs: number;
  /** Index into planRuns(suite) of the first run not yet recorded. */
  nextRun: number;
  runs: RunRecord[];
  errors: string[];
  deviceEvents: DeviceEvent[];
  flightIntervals: [string, number[]][];
  refreshMs: number | null;
  interrupted: boolean;
  /** The run that had started when the page last saved its state; a reload that finds it next means the page was ended during it. */
  inProgress: string | null;
  editedScenes: string[];
  baseBytes: number | null;
  perPixelBytes: number | null;
  reloads: number;
  /** The device as it was before the reload: afterwards there may be none to describe. */
  device?: DeviceRecord | null;
  /** Errors and warnings of the console before the reload. */
  consoleErrors?: string[];
}

/** Waits before the browser is asked for a graphics device again, ms: one that restarts its graphics process has none for a while. */
export const ASK_AGAIN_MS: readonly number[] = [1000, 2000, 4000, 8000];

/** Lines of the console kept for the report. */
export const CONSOLE_LINES = 30;

/** Below this per extra pixel the calibration is not trusted (two rgba32f per-pixel buffers). */
const MIN_PER_PIXEL_BYTES = 32;
/** Margin on the memory estimate. */
const MEMORY_SAFETY = 1.5;
/**
 * Swapchain bytes per canvas pixel, which no tracker sees: up to three
 * rgba16float (extended range) images.
 */
export const SWAPCHAIN_BYTES_PER_PIXEL = 3 * 8;
/**
 * The canvas ladder: areas between DPR 1 and native a factor LADDER_STEP
 * apart (one quality tier). After a loss above DPR 1, later runs on larger
 * canvases go ahead at the largest step below the smallest lost area.
 */
export const LADDER_STEP = 1.5 ** 2;

/** The largest ladder area (DPR 1 area × LADDER_STEP^k, k ≥ 1) below `lost`, or null when none lies above DPR 1. */
export function ladderArea(base: number, lost: number): number | null {
  let area: number | null = null;
  for (let a = base * LADDER_STEP; a < lost; a *= LADDER_STEP) area = a;
  return area;
}

/** A canvas scaled down to at most `area` pixels, same aspect. */
export function fitArea(size: {width: number; height: number}, area: number) {
  const k = Math.min(1, Math.sqrt(area / (size.width * size.height)));
  return {width: Math.max(1, Math.floor(size.width * k)), height: Math.max(1, Math.floor(size.height * k))};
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
class DeviceLost extends Error {}
class DeviceUnavailable extends Error {}

export class BenchmarkRunner {
  private errors: string[] = [];
  private events: DeviceEvent[] = [];
  private gpuOk = true;
  private recoveries = 0;
  /** Set when the device was lost or rebuilt since the current run began. */
  private lostReason: string | null = null;
  private inRun = false;
  private runId: string | null = null;
  /** Device losses so far, by optics and canvas area. */
  private losses: {optics: string; area: number}[] = [];
  private baseBytes: number | null = null;
  private perPixelBytes: number | null = null;
  private calibrationArea = 0;
  private smallestArea = 0;
  private reloads = 0;
  private refreshMs: number | null = null;
  private interrupted = false;
  private started = 0;
  private estimate = 0;
  private estimateDone = 0;
  private pending: Promise<unknown>[] = [];
  private workerRestarts = 0;

  constructor(private readonly host: BenchHost, private readonly engine: BenchEngine, private readonly options: RunnerOptions) {}

  private get suite() { return this.options.suite; }

  private check() {
    if (this.abandoned || this.options.cancelled?.()) throw new Cancelled('Cancelled');
  }

  private async tick(): Promise<number> {
    this.check();
    const now = await this.host.nextFrame();
    if (this.host.hidden()) this.interrupted = true;
    this.check();
    this.watchGpu();
    if (this.inRun && this.lostReason) throw new DeviceLost(this.lostReason);
    return now;
  }

  private event(kind: DeviceEvent['kind'], reason: string | null) {
    this.events.push({t: round3(this.host.now() - this.started), at: new Date().toISOString(), run: this.runId, kind, reason});
  }

  /** Log device losses and recoveries; a rebuild during a run invalidates it. */
  private watchGpu() {
    if (this.engine.backend !== 'webgpu') return;
    const status = this.engine.gpuStatus();
    const rebuilt = status.recoveries !== this.recoveries;
    this.recoveries = status.recoveries;
    if (rebuilt || !status.ok) {
      const reason = status.reason ?? 'Graphics device lost';
      // One loss is one event, however many callbacks it spans. It carries
      // what ended the device, not a reconnect error seen since.
      if (this.gpuOk) this.event('lost', status.lossReason ?? reason);
      this.lostReason ??= status.lossReason ?? reason;
    }
    if (status.ok && (!this.gpuOk || rebuilt)) this.event('recovered', null);
    this.gpuOk = status.ok;
    const restarts = status.workerRestarts ?? 0;
    if (restarts > this.workerRestarts) this.event('workerRestart', status.workerReason ?? null);
    this.workerRestarts = restarts;
  }

  /** Wait for the app to reconnect a lost device; give up after recoveryWaitMs. */
  private async awaitDevice() {
    if (this.engine.backend !== 'webgpu') return;
    this.watchGpu();
    const wait = this.options.recoveryWaitMs ?? 20000;
    const start = this.host.now();
    let asked = 0, since = start;
    while (!this.engine.gpuStatus().ok) {
      let gone = this.engine.gpuStatus().unavailable;
      // Refused: ask again after ever longer waits. Only then does a new page help (WebKit never answers this one again).
      if (gone && this.engine.askAgain && asked < ASK_AGAIN_MS.length) {
        gone = false;
        if (this.host.now() - since > ASK_AGAIN_MS[asked]!) { if (this.engine.askAgain()) { asked++; since = this.host.now(); } }
      } else if (gone && asked && this.host.now() - since < ASK_AGAIN_MS[0]!) gone = false;
      if (gone || this.host.now() - start > wait) {
        const reason = gone ? 'the browser refuses a new graphics adapter on this page'
          : this.engine.gpuStatus().reason ?? 'Graphics device unavailable';
        this.event('unavailable', reason);
        throw new DeviceUnavailable(reason);
      }
      this.progress(this.runIndex, this.plan, 'waiting for the graphics device', 0);
      await this.tick();
    }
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
    // A lost device may never complete its submissions.
    const complete = (p: Promise<unknown>, ms: number) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      return Promise.race([p, new Promise(resolve => { timer = setTimeout(resolve, ms); })]).finally(() => clearTimeout(timer));
    };
    for (;;) {
      const now = await this.tick();
      if (now - start > timeoutMs) break;
      const frame = this.engine.frame(now);
      if (frame.rendered && !first) {
        first = (frame.done ?? Promise.resolve()).then(() => { firstFrameMs = round3(this.host.now() - start); }, () => {});
      }
      if (frame.rendered && !frame.refining && settledMs === null) settledMs = round3(this.host.now() - start);
      if (!frame.wanted && first) {
        await complete(first, 5000);
        return {firstFrameMs, settledMs: settledMs ?? round3(now - start), timedOut: false, idleMs: round3(now - start)};
      }
    }
    if (first) await complete(first, 1000);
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
      phases: {}, peakTrackedBytes: null, limit: null, frames: null,
    };
  }

  /**
   * Bytes a run is expected to need, before it starts: the heaviest
   * same-optics DPR 1 run (or the calibration base) for everything but the
   * canvas, MEMORY_SAFETY × calibrated bytes per extra pixel, and the
   * untracked swapchain. Null until there is a base to scale.
   */
  private memoryEstimate(run: PlannedRun, area: number, runs: RunRecord[]) {
    const extra = Math.max(0, area - this.calibrationArea);
    const peaks = runs.filter(r => r.status === 'ok' && r.optics === run.optics.id && r.peakTrackedBytes !== null)
      .map(r => r.peakTrackedBytes!);
    const base = Math.max(this.baseBytes ?? 0, ...peaks);
    if (!(base > 0)) return null;
    const perPixel = Math.max(MIN_PER_PIXEL_BYTES, this.perPixelBytes ?? 0);
    const swapchain = SWAPCHAIN_BYTES_PER_PIXEL * area;
    return {bytes: Math.round(base + MEMORY_SAFETY * perPixel * extra + swapchain), base, perPixel, extra, swapchain};
  }

  /**
   * The canvas a run may use after earlier losses: its own size, a smaller
   * ladder step, or null (skip). Losses at DPR 1 count per optics mode (the
   * gate's survey runs get a second chance: a loss may be transient); a loss
   * above DPR 1 caps every later canvas at the ladder step below it.
   */
  private ladderFor(run: PlannedRun, size: {width: number; height: number}): {size: {width: number; height: number}; limit: RunLimit | null} {
    const area = size.width * size.height;
    const atBase = this.losses.filter(l => l.optics === run.optics.id && l.area <= this.smallestArea).length;
    if (atBase >= (run.optics.id === 'survey' && area <= this.smallestArea ? 2 : 1)) {
      return {size, limit: {kind: 'deviceLost', estimateBytes: null, budgetBytes: null, peakBytes: null,
        detail: `the device was lost ${atBase}× in ${run.optics.id} at DPR 1`}};
    }
    const above = this.losses.filter(l => l.area > this.smallestArea).map(l => l.area);
    if (!above.length) return {size, limit: null};
    const lost = Math.min(...above);
    if (area < lost) return {size, limit: null};
    const step = ladderArea(this.smallestArea, lost);
    if (step === null) {
      return {size, limit: {kind: 'deviceLost', estimateBytes: null, budgetBytes: null, peakBytes: null,
        detail: `the device was lost on a ${lost}-pixel canvas; no ladder step lies between DPR 1 and it`}};
    }
    const fitted = fitArea(size, step);
    return {size: fitted, limit: {kind: 'ladder', estimateBytes: null, budgetBytes: null, peakBytes: null,
      detail: `ran at ${fitted.width}×${fitted.height}, the ladder step below a device loss on a ${lost}-pixel canvas`}};
  }

  /**
   * Whether the device can take a run on this canvas before it starts:
   * canvas limits, the memory budget, and on mobile the projected GPU time
   * of one submit, scaled from the longest measured at DPR 1 in the same
   * scene and optics.
   */
  private limitFor(run: PlannedRun, size: {width: number; height: number}, runs: RunRecord[]): RunLimit | null {
    const area = size.width * size.height;
    const mb = (b: number) => `${Math.round(b / 1048576)} MB`;
    const limits = this.host.device().limits;
    const dim = limits.maxTextureDimension2D;
    if (dim && (size.width > dim || size.height > dim)) {
      return {kind: 'texture', estimateBytes: null, budgetBytes: null, peakBytes: null,
        detail: `${size.width}×${size.height} exceeds maxTextureDimension2D ${dim}`};
    }
    // The largest per-pixel buffers are rgba32float.
    const binding = Math.min(limits.maxStorageBufferBindingSize ?? Infinity, limits.maxBufferSize ?? Infinity);
    if (area * 16 > binding) {
      return {kind: 'texture', estimateBytes: area * 16, budgetBytes: binding, peakBytes: null,
        detail: `a ${area}-pixel rgba32float buffer exceeds the device's ${binding}-byte buffer limit`};
    }
    const budget = this.host.memoryBudget();
    const estimate = this.memoryEstimate(run, area, runs);
    if (budget.budgetBytes !== null && estimate && estimate.extra > 0 && estimate.bytes > budget.budgetBytes) {
      return {kind: 'memory', estimateBytes: estimate.bytes, budgetBytes: budget.budgetBytes, peakBytes: null,
        detail: `estimated ${mb(estimate.bytes)} (${mb(estimate.base)} at DPR 1 + ${MEMORY_SAFETY} × ${round3(estimate.perPixel)} B × ` +
          `${estimate.extra} extra pixels + ${mb(estimate.swapchain)} swapchain) exceeds the ${mb(budget.budgetBytes)} budget (${budget.source})`};
    }
    const frameBudget = budget.frameGpuBudgetMs;
    if (frameBudget !== null && area > this.calibrationArea) {
      const small = runs.find(r => r.status === 'ok' && r.scene === run.scene.id && r.optics === run.optics.id && r.actual);
      // The longest single frame, not a typical one: the OS ends one long submit.
      const spans = [small?.phases.flight?.gpu.spanMs?.p99, small?.phases.hold?.gpu.spanMs?.max]
        .filter((x): x is number => typeof x === 'number' && x > 0);
      const done = [small?.phases.flight?.submitToDoneMs, small?.phases.hold?.submitToDoneMs]
        .map(d => d?.n ? d.max : undefined).filter((x): x is number => typeof x === 'number' && x > 0);
      const gpuMs = spans.length ? Math.max(...spans) : done.length ? Math.max(...done) : null;
      if (small?.actual && gpuMs !== null) {
        const projected = gpuMs * area / (small.actual.width * small.actual.height);
        if (projected > frameBudget) {
          return {kind: 'gpuTime', estimateBytes: null, budgetBytes: null, peakBytes: null,
            detail: `projected ${Math.round(projected)} ms of GPU work in the longest frame (${round3(gpuMs)} ms at ` +
              `${small.actual.width}×${small.actual.height}) exceeds ${frameBudget} ms`};
        }
      }
    }
    return null;
  }

  /** Live tracked bytes at the DPR 1 size and at 1.5× its area, with the last scene and optics: the cost of a canvas pixel. */
  private async calibrate(size: {width: number; height: number}) {
    const live = () => this.engine.memory()?.liveBytes ?? null;
    this.engine.setCanvas(size.width, size.height);
    await this.settle(this.host.now(), Math.min(8000, this.suite.settleTimeoutMs));
    const base = live();
    if (base === null) return;
    this.baseBytes = base;
    const k = Math.sqrt(1.5);
    const big = {width: Math.round(size.width * k), height: Math.round(size.height * k)};
    this.engine.setCanvas(big.width, big.height);
    await this.settle(this.host.now(), Math.min(8000, this.suite.settleTimeoutMs));
    const grown = live();
    this.engine.setCanvas(size.width, size.height);
    await this.settle(this.host.now(), Math.min(8000, this.suite.settleTimeoutMs));
    if (grown !== null) this.perPixelBytes = round3(Math.max(0, grown - base) / (big.width * big.height - this.calibrationArea));
  }

  private checkpoint(nextRun: number, runs: RunRecord[], createdAt: string): BenchCheckpoint {
    return {
      schemaVersion: BENCH_SCHEMA_VERSION, suite: this.suite.id, createdAt,
      elapsedMs: round3(this.host.now() - this.started), nextRun, runs: [...runs], errors: [...this.errors],
      deviceEvents: [...this.events], flightIntervals: [...this.flightIntervals], refreshMs: this.refreshMs,
      interrupted: this.interrupted, inProgress: null, editedScenes: [...this.editedScenes],
      baseBytes: this.baseBytes, perPixelBytes: this.perPixelBytes, reloads: this.reloads,
      device: this.device, consoleErrors: this.consoleErrors(),
    };
  }

  private readonly editedScenes = new Set<string>();
  private runs: RunRecord[] = [];
  private createdAt = '';
  private device: DeviceRecord | null = null;
  private quality: QualityRecord | null = null;
  private overheadRecord: OverheadRecord | null = null;
  /** What gives the page back as it was; null before the start and once that is done. */
  private restore: (() => void) | null = null;
  /** Index in `runs` of the last run that drew to its end: a loss that shows before the next one draws is its doing. */
  private drawn: number | null = null;
  private abandoned = false;

  /** The device went after a run's last picture, before anything else was drawn: that run is the one to name. Whether there was one. */
  private blame(): boolean {
    const i = this.drawn, run = i === null ? undefined : this.runs[i];
    if (!this.lostReason || !run) return false;
    const reason = this.lostReason, size = run.actual ?? run.requested;
    this.drawn = null;
    this.lostReason = null;
    this.runs[i!] = {...run, status: 'failed', reason: `device lost: ${reason} (just after its last picture)`, actual: size,
      limit: {kind: 'deviceLost', estimateBytes: null, budgetBytes: this.host.memoryBudget().budgetBytes, peakBytes: run.peakTrackedBytes, detail: reason}};
    this.errors.push(`${run.id}: ${reason}`);
    this.losses.push({optics: run.optics, area: size.width * size.height});
    this.flightIntervals.delete(run.id);
    this.options.onCheckpoint?.(this.checkpoint(this.runs.length, this.runs, this.createdAt));
    return true;
  }

  /** Gives the page back, once. */
  private giveBack() {
    const restore = this.restore;
    this.restore = null;
    try {
      restore?.();
    } catch (error) {
      this.errors.push(`restore: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private consoleErrors() {
    return [...this.options.resume?.consoleErrors ?? [], ...this.options.consoleErrors?.() ?? []].slice(-CONSOLE_LINES);
  }

  async run(): Promise<BenchmarkReport> {
    const {host, engine, suite} = this;
    const resume = this.options.resume;
    this.started = host.now() - (resume?.elapsedMs ?? 0);
    this.plan = planRuns(suite);
    this.estimate = estimateDurationMs(suite, s => engine.poseCounts(s));
    const createdAt = resume?.createdAt ?? this.options.createdAt ?? new Date().toISOString();
    const runs: RunRecord[] = resume ? [...resume.runs] : [];
    this.runs = runs;
    this.createdAt = createdAt;
    if (resume) {
      this.errors = [...resume.errors];
      this.events = [...resume.deviceEvents];
      for (const [id, values] of resume.flightIntervals) this.flightIntervals.set(id, values);
      this.refreshMs = resume.refreshMs;
      this.interrupted = resume.interrupted;
      for (const scene of resume.editedScenes) this.editedScenes.add(scene);
      this.baseBytes = resume.baseBytes;
      this.perPixelBytes = resume.perPixelBytes;
      this.reloads = resume.reloads;
      this.runIndex = resume.nextRun;
      this.event('resumed', 'continued after a page reload');
    }
    const state = engine.begin();
    this.restore = () => { engine.setProfiling(false); engine.end(state); };
    this.quality = engine.quality();
    // Read the device now: after a loss there may be no adapter to describe, and after a reload without one the record of before stands.
    const seen = host.device();
    this.device = seen.adapter || !resume?.device ? seen : {...resume.device};
    let cancelled = false;
    let aborted: string | null = null;
    const view = host.view();
    // Native and DPR 1 coincide on a DPR 1 display: run that size once.
    const duplicateNative = view.dpr === 1;
    const wantsNative = !duplicateNative && this.plan.some(r => r.canvas.scale === 'native');
    const smallest = this.plan.map(r => this.canvasSize(r.canvas)).sort((a, b) => a.width * a.height - b.width * b.height)[0];
    this.smallestArea = smallest ? smallest.width * smallest.height : 0;
    // Calibration runs at the smallest (DPR 1) size.
    this.calibrationArea = this.smallestArea;
    // A lost run's `actual` is the canvas it was drawing (a ladder step may be smaller than requested).
    const lostArea = (r: RunRecord) => (r.actual ?? r.requested).width * (r.actual ?? r.requested).height;
    for (const r of runs) {
      if (r.status === 'failed' && r.limit?.kind === 'deviceLost') this.losses.push({optics: r.optics, area: lostArea(r)});
    }
    // The page was ended during this run (the system, not a reported loss): record it and move on.
    const killed = resume?.inProgress && this.plan[resume.nextRun]?.id === resume.inProgress ? this.plan[resume.nextRun]! : null;
    if (killed) {
      const record = this.emptyRun(killed, 'failed', 'device lost: the page was ended during this run');
      // The same losses give the same ladder step: that is the canvas it was drawing.
      record.actual = this.ladderFor(killed, record.requested).size;
      record.limit = {kind: 'deviceLost', estimateBytes: null, budgetBytes: host.memoryBudget().budgetBytes, peakBytes: null,
        detail: 'the page was ended during this run'};
      runs.push(record);
      this.errors.push(`${killed.id}: the page was ended during this run`);
      this.losses.push({optics: killed.optics.id, area: lostArea(record)});
      this.events.push({t: round3(host.now() - this.started), at: new Date().toISOString(), run: killed.id, kind: 'lost',
        reason: 'the page was ended during this run'});
      // Kept at once: the page may end again before the next run is over, and then this one must not be tried anew.
      this.options.onCheckpoint?.(this.checkpoint(resume!.nextRun + 1, runs, createdAt));
    }
    if (engine.backend === 'webgpu') {
      const status = engine.gpuStatus();
      this.recoveries = status.recoveries;
      this.gpuOk = status.ok;
    }
    if (this.options.abortReason) aborted = this.options.abortReason;
    engine.setProfiling(true);
    try {
      if (aborted) throw new DeviceUnavailable(aborted);
      if (this.refreshMs === null) {
        this.progress(0, this.plan, 'measuring the display', 0);
        await this.measureRefresh();
      }
      let loaded: string | null = null;
      let skipReason: string | null = null;
      for (this.runIndex = (resume?.nextRun ?? 0) + (killed ? 1 : 0); this.runIndex < this.plan.length; this.runIndex++) {
        const run = this.plan[this.runIndex]!;
        // A loss seen only now came from the run before; what is planned next depends on it.
        this.watchGpu();
        this.blame();
        const counts = truncate(engine.poseCounts(run.scene), suite);
        const runMs = RUN_SETUP_MS + (counts.flight + counts.hold + counts.reverse) * 1000 / POSE_RATE_HZ;
        if (this.options.cancelled?.()) {
          cancelled = true;
          runs.push(this.emptyRun(run, 'cancelled', 'Cancelled'));
          continue;
        }
        const firstOfScene = loaded !== run.scene.id;
        if (firstOfScene) this.estimateDone += SCENE_LOAD_MS + (suite.edits && !this.editedScenes.has(run.scene.id) ? 2 * EDIT_MS : 0);
        if (duplicateNative && run.canvas.scale === 'native') {
          runs.push(this.emptyRun(run, 'skipped', DUPLICATE_NATIVE));
          this.estimateDone += runMs;
          this.options.onCheckpoint?.(this.checkpoint(this.runIndex + 1, runs, createdAt));
          continue;
        }
        const record = this.emptyRun(run, 'ok', null);
        // Before the first larger canvas, learn what a canvas pixel costs.
        if (wantsNative && this.baseBytes === null && engine.memory() &&
            record.requested.width * record.requested.height > this.smallestArea && loaded) {
          try {
            await this.awaitDevice();
            this.progress(this.runIndex, this.plan, 'measuring canvas memory', 0);
            await this.calibrate(smallest!);
          } catch (error) {
            if (error instanceof Cancelled || error instanceof DeviceUnavailable) throw error;
            this.errors.push(`calibration: ${error instanceof Error ? error.message : String(error)}`);
          }
        }
        const ladder = this.ladderFor(run, record.requested);
        const size = ladder.size;
        const limit = ladder.limit?.kind === 'deviceLost' ? ladder.limit : this.limitFor(run, size, runs);
        if (limit) {
          runs.push({...record, status: 'skipped', reason: `${limit.kind}: ${limit.detail}`, limit});
          this.estimateDone += runMs;
          this.options.onCheckpoint?.(this.checkpoint(this.runIndex + 1, runs, createdAt));
          continue;
        }
        record.limit = ladder.limit;
        const estimate = this.memoryEstimate(run, size.width * size.height, runs)?.bytes ?? null;
        try {
          await this.awaitDevice();
          if (!engine.ok()) throw new Error('Graphics device unavailable');
          if (this.blame()) { this.runIndex--; continue; }
          this.lostReason = null;
          this.runId = run.id;
          this.inRun = true;
          this.options.onRunStart?.(run.id);
          const start = host.now();
          if (firstOfScene) {
            loaded = run.scene.id;
            skipReason = engine.loadScene(run.scene);
          }
          if (skipReason) {
            this.inRun = false;
            runs.push({...record, status: 'skipped', reason: skipReason});
            this.estimateDone += runMs;
            this.options.onCheckpoint?.(this.checkpoint(this.runIndex + 1, runs, createdAt));
            continue;
          }
          this.progress(this.runIndex, this.plan, `${run.id} · loading`, 0);
          engine.setOptics(run.optics);
          engine.setCanvas(size.width, size.height);
          const path = engine.path(run.scene);
          engine.resetPeak();
          const load = await this.settle(start, suite.settleTimeoutMs);
          record.load = {firstFrameMs: load.firstFrameMs, settledMs: load.settledMs, timedOut: load.timedOut};
          if (suite.edits && !this.editedScenes.has(run.scene.id)) {
            this.editedScenes.add(run.scene.id);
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
          this.inRun = false;
          // A loss after the last callback still taints the run.
          this.watchGpu();
          if (this.lostReason) throw new DeviceLost(this.lostReason);
        } catch (error) {
          this.inRun = false;
          if (error instanceof Cancelled) {
            cancelled = true;
            runs.push({...record, status: 'cancelled', reason: 'Cancelled'});
            continue;
          }
          if (error instanceof DeviceUnavailable) {
            this.blame();
            aborted = `No graphics device: ${error.message}`;
            this.errors.push(`${run.id}: ${aborted}`);
            break;
          }
          const message = error instanceof Error ? error.message : String(error);
          this.errors.push(`${run.id}: ${message}`);
          const lost = error instanceof DeviceLost;
          if (lost) {
            this.lostReason = null;
            this.drawn = null;
            this.losses.push({optics: run.optics.id, area: size.width * size.height});
            this.flightIntervals.delete(run.id);
          }
          runs.push({...record, status: 'failed', reason: lost ? `device lost: ${message}` : message,
            actual: lost ? size : record.actual,
            limit: lost ? {kind: 'deviceLost', estimateBytes: estimate, budgetBytes: host.memoryBudget().budgetBytes,
              peakBytes: engine.memory()?.peakBytes ?? null, detail: message} : record.limit});
          this.estimateDone += runMs;
          this.options.onCheckpoint?.(this.checkpoint(this.runIndex + 1, runs, createdAt));
          if (!lost) continue;
          // A browser that will not give this page a device again ends the
          // suite here, so the page can reload and resume from the next run.
          try {
            await this.awaitDevice();
          } catch (wait) {
            if (wait instanceof DeviceUnavailable) {
              aborted = `No graphics device: ${wait.message}`;
              this.errors.push(`${run.id}: ${aborted}`);
              break;
            }
            if (wait instanceof Cancelled) cancelled = true;
            else throw wait;
          }
          continue;
        }
        runs.push(record);
        this.drawn = runs.length - 1;
        this.estimateDone += runMs;
        this.options.onCheckpoint?.(this.checkpoint(this.runIndex + 1, runs, createdAt));
      }
      this.runId = null;
      if (!cancelled && !aborted) {
        try {
          await this.awaitDevice();
          this.overheadRecord = await this.overhead();
        } catch (error) {
          if (error instanceof Cancelled) cancelled = true;
          else if (error instanceof DeviceUnavailable) aborted = `No graphics device: ${error.message}`;
          else this.errors.push(`overhead: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    } catch (error) {
      if (error instanceof Cancelled) cancelled = true;
      else if (!(error instanceof DeviceUnavailable)) this.errors.push(error instanceof Error ? error.message : String(error));
    } finally {
      this.inRun = false;
      await this.drain();
      this.giveBack();
    }
    return this.report(cancelled, aborted);
  }

  /**
   * Ends now with what there is, for a stop that cannot wait: a graphics device may never answer again. The page is given
   * back at once. Should the device answer later, the runner finds itself abandoned and changes nothing more.
   */
  abandon(): BenchmarkReport {
    this.abandoned = true;
    this.giveBack();
    return this.report(true, null);
  }

  private report(cancelled: boolean, aborted: string | null): BenchmarkReport {
    const {host, engine, suite} = this;
    // Runs never reached after a cancel or a lost device.
    const runs = [...this.runs, ...this.plan.slice(this.runs.length).map(run => aborted
      ? {...this.emptyRun(run, 'skipped', `not reached: ${aborted}`),
        limit: {kind: 'deviceLost' as const, estimateBytes: null, budgetBytes: null, peakBytes: null, detail: aborted}}
      : this.emptyRun(run, 'cancelled', 'Cancelled'))];
    const memory = engine.memory();
    return {
      schema: BENCH_SCHEMA,
      schemaVersion: BENCH_SCHEMA_VERSION,
      scenarioSetVersion: SCENARIO_SET_VERSION,
      suite: suite.id,
      createdAt: this.createdAt,
      durationMs: round3(host.now() - this.started),
      completed: !cancelled && !aborted && runs.every(r => r.status !== 'cancelled'),
      cancelled,
      aborted,
      reloads: this.reloads,
      deviceEvents: this.events,
      memoryBudget: {...host.memoryBudget(), baseBytes: this.baseBytes, perPixelBytes: this.perPixelBytes},
      interrupted: this.interrupted,
      build: host.build(),
      device: {...this.device ?? host.device(), refreshHz: this.refreshMs ? round3(1000 / this.refreshMs) : null},
      quality: this.quality ?? engine.quality(),
      qualityTiers: null,
      boot: engine.boot(),
      memory: {peakTrackedBytes: memory?.peakBytes ?? null, liveTrackedBytes: memory?.liveBytes ?? null},
      profilingOverhead: this.overheadRecord,
      runs,
      summary: {...summarise(runs), gate: gate(runs, this.flightIntervals, this.refreshMs),
        gateDpr1: gate(runs, this.flightIntervals, this.refreshMs, GATE_DPR1)},
      errors: this.errors,
      consoleErrors: this.consoleErrors(),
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

/** Why a native run is skipped on a DPR 1 display; the gate then reads the DPR 1 run. */
export const DUPLICATE_NATIVE = 'devicePixelRatio is 1, so native is the dpr1 run';

/**
 * The frame-rate gate: flight phase, survey optics, native canvas by default
 * (GATE_DPR1 is the secondary line), per scene and per scene group. A scene
 * passes when its p50 and p95 flight frame intervals are within the budget; a
 * group passes when every one of its scenes ran and the pooled intervals pass.
 * On a DPR 1 display the native gate reads the DPR 1 runs, which are the same size.
 */
export function gate(runs: RunRecord[], intervals: ReadonlyMap<string, number[]>, refreshMs: number | null = null,
  spec: GateSpec = GATE): GateRecord {
  const {phase, optics, canvas, budgetMs} = spec;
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
    const find = (c: string) => runs.find(r => r.scene === scene.id && r.optics === optics && r.canvas === c);
    let run = find(canvas);
    if (run?.status === 'skipped' && run.reason === DUPLICATE_NATIVE) run = find('dpr1') ?? run;
    // A run on a smaller ladder canvas is not this canvas: it stays in its run record only.
    const ladder = run?.status === 'ok' && run.limit?.kind === 'ladder';
    const values = run?.status === 'ok' && !ladder ? intervals.get(run.id) ?? [] : [];
    const d = distribution(values);
    const measured = run?.status === 'ok' && !ladder && d.n > 0;
    scenes[scene.id] = {
      group: scene.group, status: ladder ? 'ladder' : run?.status ?? 'not-run', frames: d.n,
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

export function summarise(runs: RunRecord[]): Omit<BenchmarkReport['summary'], 'gate' | 'gateDpr1'> {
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

/** The checkpoint that resumes an aborted report after a page reload, or null when nothing is left to run. */
export function resumeFrom(report: BenchmarkReport, previous: BenchCheckpoint | undefined): BenchCheckpoint | null {
  if (!report.aborted) return null;
  const done = report.runs.filter(r => !r.reason?.startsWith('not reached'));
  if (done.length >= report.runs.length) return null;
  const flightIntervals: [string, number[]][] = [];
  for (const run of done) {
    const rows = run.frames?.rows;
    const columns = run.frames?.columns;
    if (!rows || !columns) continue;
    const phase = columns.indexOf('phase'), interval = columns.indexOf('intervalMs');
    flightIntervals.push([run.id, rows.filter(r => r[phase] === 'flight' && typeof r[interval] === 'number')
      .map(r => r[interval] as number)]);
  }
  return {
    schemaVersion: BENCH_SCHEMA_VERSION, suite: report.suite, createdAt: report.createdAt, elapsedMs: report.durationMs,
    nextRun: done.length, runs: done, errors: report.errors.filter(e => !e.includes('No graphics device')),
    deviceEvents: report.deviceEvents, flightIntervals, refreshMs: report.device.refreshHz ? 1000 / report.device.refreshHz : null,
    interrupted: report.interrupted, inProgress: null,
    editedScenes: [...new Set([...previous?.editedScenes ?? [], ...done.filter(r => r.edits).map(r => r.scene)])],
    baseBytes: report.memoryBudget.baseBytes, perPixelBytes: report.memoryBudget.perPixelBytes,
    reloads: report.reloads + 1, device: report.device, consoleErrors: report.consoleErrors ?? [],
  };
}

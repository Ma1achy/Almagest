// The benchmark report: a versioned, platform-neutral JSON document. A
// native (wgpu) build emits the same shape with `build.platform: 'native'`.
// docs/benchmark.md describes every field. Bump BENCH_SCHEMA_VERSION on any
// change that a reader must know about; adding an optional field is not one.
//
// Units: every time is in milliseconds, every size in device pixels, every
// memory figure in bytes. A value a platform cannot measure is null.

import type { Dist, FpsSummary, PassBucket } from './stats';
import { PASS_BUCKETS } from './stats';

export const BENCH_SCHEMA = 'almagest.benchmark';
export const BENCH_SCHEMA_VERSION = 6;

export interface BuildRecord {
  app: string;
  version: string;
  commit: string | null;
  dirty: boolean | null;
  /** 'build' for a production bundle, 'development' for a dev server. */
  mode: string;
  platform: 'web' | 'native';
}

export interface AdapterRecord {
  vendor: string | null;
  architecture: string | null;
  device: string | null;
  description: string | null;
  isFallbackAdapter: boolean | null;
}

export interface DeviceRecord {
  backend: string;
  adapter: AdapterRecord | null;
  adapterFeatures: string[];
  deviceFeatures: string[];
  /** Adapter limits (what the hardware offers). */
  limits: Record<string, number>;
  /** Limits of the device the renderer created (what it asked for); empty without a device. */
  deviceLimits: Record<string, number>;
  shaderF16: boolean | null;
  subgroups: boolean | null;
  timestampQuery: boolean | null;
  /** Renderer quality reduction after memory pressure (0 = none). */
  gpuTier: number | null;
  reducedFeatures: boolean | null;
  devicePixelRatio: number;
  cssWidth: number;
  cssHeight: number;
  /** From the median idle display callback interval before the runs. */
  refreshHz: number | null;
  userAgent: string | null;
  platform: string | null;
  hardwareConcurrency: number | null;
  deviceMemoryGb: number | null;
  /** The render area (pixels) this device learned to hold after an unexplained loss, for this build; null when none. */
  safeAreaPx: number | null;
}

export interface QualityRecord {
  qualityTier: string | null;
  /** Settings in effect that change cost, as the engine reports them. */
  settings: Record<string, string | number | boolean | null>;
}

export interface GpuSummary {
  /** Fraction of rendered frames with timestamp results (the readback ring can be busy). */
  coverage: number;
  spanMs: Dist | null;
  passes: Record<PassBucket, Dist> | null;
}

export interface PhaseSummary {
  /** Display callbacks in the phase. */
  callbacks: number;
  rendered: number;
  /** Rendered frames that reused the previous optical samples (detector and display only). */
  detectorOnly: number;
  /** Callbacks where a frame was wanted but the GPU queue was full. */
  coalesced: number;
  posesSkipped: number;
  /** First callback of the phase to the first callback of the next phase (or the end of the flight). */
  wallMs: number;
  /** Rendered frames per second of wallMs. Null for the hold, where the renderer draws only to refine. */
  fps: number | null;
  /** Pictures a second from frame intervals: median and worst hundredth (1% low). */
  fpsSummary: FpsSummary;
  /** Callbacks with nothing to draw. */
  idleFraction: number;
  /**
   * Hold only: first hold callback to the first callback after which no
   * full frame is needed (nothing left to refine). Detector-only frames for
   * exposure adaptation can follow.
   */
  convergedMs: number | null;
  /** Hold only: first hold callback to the first callback with nothing to draw. */
  idleAfterMs: number | null;
  /** Fraction of frame intervals within 1.5 refresh periods. */
  onTimeFraction: number | null;
  droppedFrames: number;
  intervalMs: Dist;
  /** Wall time of one session frame on the CPU (catalogue, LOD, encoding, submit). */
  cpuMs: Dist;
  /** The renderer's own CPU stage total. */
  renderCpuMs: Dist;
  /** Submission to queue completion. Measured with or without timestamps. */
  submitToDoneMs: Dist;
  gpu: GpuSummary;
  /** The same costs split by frame kind: a full frame redraws the scene, a detector frame reuses it. */
  byKind: {full: KindSummary; detector: KindSummary};
}

export interface KindSummary {
  frames: number;
  cpuMs: Dist;
  submitToDoneMs: Dist;
  /** Over frames with timestamp results. */
  gpuSpanMs: Dist;
}

export interface EditTiming {
  firstFrameMs: number | null;
  settledMs: number | null;
  timedOut: boolean;
}

export type RunStatus = 'ok' | 'skipped' | 'failed' | 'cancelled';

export interface FrameTable {
  columns: string[];
  rows: (number | string | null)[][];
}

export interface RunRecord {
  id: string;
  scene: string;
  /** Universe address of this place (UnG ... / UnS ...). */
  address: string;
  group: string;
  optics: string;
  canvas: string;
  status: RunStatus;
  reason: string | null;
  requested: {width: number; height: number};
  /** Resolution really drawn by the engine (accounting for renderScale and device limits). */
  actual: {width: number; height: number} | null;
  /** Scene or optics change until the first frame and until converged. */
  load: EditTiming | null;
  edits: {model: EditTiming; detector: EditTiming} | null;
  phases: Record<string, PhaseSummary>;
  /** Median milliseconds by part for the flight (GPU pass buckets when stamped, else CPU). */
  partsMs: Record<string, number> | null;
  /** Engine parts still loading or refining after load settle or flight; empty when fully loaded. */
  stillLoading: string[];
  peakTrackedBytes: number | null;
  /** Why a run was skipped or failed for lack of device resources; null otherwise. */
  limit: RunLimit | null;
  frames: FrameTable | null;
}

export interface RunLimit {
  /**
   * memory: the estimate exceeds the budget; texture: the canvas exceeds a
   * device limit; gpuTime: on a mobile device, the projected GPU time per
   * frame risks the OS ending the work; deviceLost: the device was lost
   * during this run, or at DPR 1 in this optics mode, or on every canvas
   * of the ladder below the smallest loss; ladder: the run went ahead on a
   * smaller canvas (`actual`), the largest step of the canvas ladder below
   * an earlier loss.
   */
  kind: 'memory' | 'texture' | 'gpuTime' | 'deviceLost' | 'ladder';
  /** The memory estimate made before the run (base, canvas pixels, swapchain), or null. */
  estimateBytes: number | null;
  budgetBytes: number | null;
  /** Peak tracked bytes measured during the run (a lost run), or null. */
  peakBytes: number | null;
  detail: string;
}

export interface DeviceEvent {
  /** ms since the benchmark started (continues across a reload). */
  t: number;
  at: string;
  run: string | null;
  /**
   * lost: the device stopped working (reason carries the browser's loss reason
   * and message); recovered: the app reconnected; unavailable: no device
   * within the wait, or the browser refuses new adapters; reload: the page
   * reloads to get a new adapter; resumed: the suite continues after a reload;
   * workerRestart: the star generation worker was restarted.
   */
  kind: 'lost' | 'recovered' | 'unavailable' | 'reload' | 'resumed' | 'workerRestart';
  reason: string | null;
}

export interface MemoryBudget {
  /** Tracked GPU bytes a run may need before it is skipped; null when no budget applies. */
  budgetBytes: number | null;
  /** How the budget was chosen (deviceMemory, mobile default, desktop default, URL override). */
  source: string;
  mobile: boolean;
  /** performance.memory.jsHeapSizeLimit where exposed. */
  jsHeapLimitBytes: number | null;
  /** Skip a larger canvas whose GPU time per frame, projected by area from DPR 1, exceeds this; null: no check. */
  frameGpuBudgetMs: number | null;
  /** Live tracked bytes at the DPR 1 calibration size, and per extra canvas pixel. Null until measured. */
  baseBytes: number | null;
  perPixelBytes: number | null;
}

export interface GateVerdict {
  frames: number;
  intervalP50Ms: number | null;
  intervalP95Ms: number | null;
  /** Null when not measured. */
  pass: boolean | null;
}

export interface GateRecord {
  phase: string;
  optics: string;
  canvas: string;
  budgetMs: number;
  /**
   * With a measured refresh rate, the budget in whole refresh periods (1 at
   * 60 Hz, 2 at 120 Hz); intervals are then judged in refresh periods.
   */
  budgetRefreshes: number | null;
  scenes: Record<string, GateVerdict & {group: string; status: string}>;
  groups: Record<string, GateVerdict & {scenes: string[]; missing: string[]}>;
  /** True only when every group passes; false when any fails; otherwise null. */
  pass: boolean | null;
}

export interface OverheadSide {
  frames: number;
  cpuMs: Dist;
  intervalMs: Dist;
  submitToDoneMs: Dist;
}

export interface OverheadRecord {
  scene: string;
  canvas: string;
  timestampQuery: boolean;
  on: OverheadSide;
  off: OverheadSide;
  /** on minus off, medians. */
  delta: {cpuP50Ms: number; intervalP50Ms: number; submitToDoneP50Ms: number};
}

export interface BenchmarkReport {
  schema: typeof BENCH_SCHEMA;
  schemaVersion: number;
  scenarioSetVersion: string;
  suite: string;
  createdAt: string;
  durationMs: number;
  completed: boolean;
  cancelled: boolean;
  /** Why the suite ended early without a cancel (no graphics device), else null. */
  aborted: string | null;
  /** Page reloads taken to get a new graphics adapter. */
  reloads: number;
  deviceEvents: DeviceEvent[];
  memoryBudget: MemoryBudget;
  /** The page was hidden at some point, so its timings are not representative. */
  interrupted: boolean;
  build: BuildRecord;
  device: DeviceRecord;
  quality: QualityRecord;
  /** Reserved for automatic quality tiers set from these measurements. */
  qualityTiers: null | Record<string, unknown>;
  boot: {
    firstFrameMs: number | null; settledMs: number | null;
    stagesMs?: Record<string, number>;
    files?: { file: string; by: string; startMs: number; endMs: number; transferred: number; bytes: number }[];
    shaders?: { asked: number; made: number };
  };
  memory: {peakTrackedBytes: number | null; liveTrackedBytes: number | null};
  profilingOverhead: OverheadRecord | null;
  runs: RunRecord[];
  summary: {
    runs: number;
    ok: number;
    skipped: number;
    failed: number;
    /** Median rendered fps over the flight phases of each scene group. */
    flightFpsByGroup: Record<string, number | null>;
    /** The GPU stage with the largest summed median across flights. */
    heaviestPass: string | null;
    /** The 60 fps gate at native device resolution. */
    gate: GateRecord;
    /** The same gate at DPR 1 (CSS pixels), the secondary line. */
    gateDpr1: GateRecord;
  };
  errors: string[];
  /** The last errors and warnings of the page's console, oldest first. */
  consoleErrors?: string[];
}

// ---------------------------------------------------------------- validation

type Check = (value: unknown, path: string, errors: string[]) => void;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function nullable(check: Check): Check {
  return (v, p, e) => { if (v !== null) check(v, p, e); };
}
const num: Check = (v, p, e) => { if (typeof v !== 'number' || !Number.isFinite(v)) e.push(`${p}: expected a finite number`); };
const str: Check = (v, p, e) => { if (typeof v !== 'string') e.push(`${p}: expected a string`); };
const bool: Check = (v, p, e) => { if (typeof v !== 'boolean') e.push(`${p}: expected a boolean`); };
const strings: Check = (v, p, e) => {
  if (!Array.isArray(v)) e.push(`${p}: expected an array of strings`);
  else v.forEach((x, i) => str(x, `${p}[${i}]`, e));
};
function oneOf(...allowed: string[]): Check {
  return (v, p, e) => { if (!allowed.includes(v as string)) e.push(`${p}: expected one of ${allowed.join(', ')}`); };
}
function shape(fields: Record<string, Check>): Check {
  return (v, p, e) => {
    if (!isObject(v)) { e.push(`${p}: expected an object`); return; }
    for (const [key, check] of Object.entries(fields)) {
      if (!(key in v)) e.push(`${p}.${key}: missing`);
      else check(v[key], `${p}.${key}`, e);
    }
  };
}
function record(check: Check): Check {
  return (v, p, e) => {
    if (!isObject(v)) { e.push(`${p}: expected an object`); return; }
    for (const [key, value] of Object.entries(v)) check(value, `${p}.${key}`, e);
  };
}
function list(check: Check): Check {
  return (v, p, e) => {
    if (!Array.isArray(v)) { e.push(`${p}: expected an array`); return; }
    v.forEach((x, i) => check(x, `${p}[${i}]`, e));
  };
}
const scalar: Check = (v, p, e) => {
  if (v !== null && !['string', 'number', 'boolean'].includes(typeof v)) e.push(`${p}: expected a scalar`);
};

const dist: Check = (v, p, e) => {
  shape({n: num, mean: num, p50: num, p95: num, p99: num, max: num})(v, p, e);
  if (isObject(v) && typeof v.p50 === 'number' && typeof v.p95 === 'number' && typeof v.p99 === 'number' &&
      typeof v.max === 'number' && !(v.p50 <= v.p95 + 1e-9 && v.p95 <= v.p99 + 1e-9 && v.p99 <= v.max + 1e-9)) {
    e.push(`${p}: percentiles out of order`);
  }
};
const passes: Check = (v, p, e) => {
  shape(Object.fromEntries(PASS_BUCKETS.map(b => [b, dist])))(v, p, e);
};
const timing = shape({firstFrameMs: nullable(num), settledMs: nullable(num), timedOut: bool});
const size = shape({width: num, height: num});
const kind = shape({frames: num, cpuMs: dist, submitToDoneMs: dist, gpuSpanMs: dist});
const fpsSummaryCheck = shape({median: nullable(num), worstHundredth: nullable(num)});
const phase = shape({
  callbacks: num, rendered: num, detectorOnly: num, coalesced: num, posesSkipped: num, wallMs: num, fps: nullable(num),
  fpsSummary: fpsSummaryCheck,
  idleFraction: num, convergedMs: nullable(num), idleAfterMs: nullable(num),
  onTimeFraction: nullable(num), droppedFrames: num,
  intervalMs: dist, cpuMs: dist, renderCpuMs: dist, submitToDoneMs: dist,
  gpu: shape({coverage: num, spanMs: nullable(dist), passes: nullable(passes)}),
  byKind: shape({full: kind, detector: kind}),
});
const frames: Check = (v, p, e) => {
  shape({columns: strings, rows: list((row, rp, re) => {
    if (!Array.isArray(row)) re.push(`${rp}: expected an array`);
    else row.forEach((x, i) => scalar(x, `${rp}[${i}]`, re));
  })})(v, p, e);
  if (isObject(v) && Array.isArray(v.columns) && Array.isArray(v.rows)) {
    const width = v.columns.length;
    v.rows.forEach((row, i) => {
      if (Array.isArray(row) && row.length !== width) e.push(`${p}.rows[${i}]: expected ${width} values`);
    });
  }
};
const run = shape({
  id: str, scene: str, address: str, group: str, optics: str, canvas: str,
  status: oneOf('ok', 'skipped', 'failed', 'cancelled'), reason: nullable(str),
  requested: size, actual: nullable(size),
  load: nullable(timing), edits: nullable(shape({model: timing, detector: timing})),
  phases: record(phase), partsMs: nullable(record(num)), stillLoading: strings, peakTrackedBytes: nullable(num),
  limit: nullable(shape({kind: oneOf('memory', 'texture', 'gpuTime', 'deviceLost', 'ladder'), estimateBytes: nullable(num),
    budgetBytes: nullable(num), peakBytes: nullable(num), detail: str})),
  frames: nullable(frames),
});
const verdict = {frames: num, intervalP50Ms: nullable(num), intervalP95Ms: nullable(num), pass: nullable(bool)};
const gateCheck = shape({
  phase: str, optics: str, canvas: str, budgetMs: num, budgetRefreshes: nullable(num),
  scenes: record(shape({...verdict, group: str, status: str})),
  groups: record(shape({...verdict, scenes: strings, missing: strings})),
  pass: nullable(bool),
});
const side = shape({frames: num, cpuMs: dist, intervalMs: dist, submitToDoneMs: dist});

const report = shape({
  schema: oneOf(BENCH_SCHEMA),
  schemaVersion: (v, p, e) => { if (v !== BENCH_SCHEMA_VERSION) e.push(`${p}: expected ${BENCH_SCHEMA_VERSION}`); },
  scenarioSetVersion: str, suite: str, createdAt: str, durationMs: num,
  completed: bool, cancelled: bool, interrupted: bool, aborted: nullable(str), reloads: num,
  deviceEvents: list(shape({t: num, at: str, run: nullable(str),
    kind: oneOf('lost', 'recovered', 'unavailable', 'reload', 'resumed', 'workerRestart'), reason: nullable(str)})),
  memoryBudget: shape({budgetBytes: nullable(num), source: str, mobile: bool, jsHeapLimitBytes: nullable(num), frameGpuBudgetMs: nullable(num),
    baseBytes: nullable(num), perPixelBytes: nullable(num)}),
  build: shape({app: str, version: str, commit: nullable(str), dirty: nullable(bool), mode: str,
    platform: oneOf('web', 'native')}),
  device: shape({
    backend: str,
    adapter: nullable(shape({vendor: nullable(str), architecture: nullable(str), device: nullable(str),
      description: nullable(str), isFallbackAdapter: nullable(bool)})),
    adapterFeatures: strings, deviceFeatures: strings, limits: record(num), deviceLimits: record(num),
    shaderF16: nullable(bool), subgroups: nullable(bool), timestampQuery: nullable(bool),
    gpuTier: nullable(num), reducedFeatures: nullable(bool),
    devicePixelRatio: num, cssWidth: num, cssHeight: num, refreshHz: nullable(num),
    userAgent: nullable(str), platform: nullable(str), hardwareConcurrency: nullable(num), deviceMemoryGb: nullable(num),
    safeAreaPx: nullable(num),
  }),
  quality: shape({qualityTier: nullable(str), settings: record(scalar)}),
  qualityTiers: nullable(record(() => {})),
  boot: shape({firstFrameMs: nullable(num), settledMs: nullable(num)}),
  memory: shape({peakTrackedBytes: nullable(num), liveTrackedBytes: nullable(num)}),
  profilingOverhead: nullable(shape({scene: str, canvas: str, timestampQuery: bool, on: side, off: side,
    delta: shape({cpuP50Ms: num, intervalP50Ms: num, submitToDoneP50Ms: num})})),
  runs: list(run),
  summary: shape({runs: num, ok: num, skipped: num, failed: num,
    flightFpsByGroup: record(nullable(num)), heaviestPass: nullable(str), gate: gateCheck, gateDpr1: gateCheck}),
  errors: strings,
});

/** Structural check of a report against BENCH_SCHEMA_VERSION. Returns the problems found; empty means valid. */
export function validateReport(value: unknown): string[] {
  const errors: string[] = [];
  report(value, '$', errors);
  if (isObject(value) && value.consoleErrors !== undefined) strings(value.consoleErrors, '$.consoleErrors', errors);
  return errors;
}

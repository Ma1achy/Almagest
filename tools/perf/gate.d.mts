// Types for gate.mjs, so the unit suite type-checks its callers.

export interface Stat {
  p50: number;
  p95: number;
  n: number;
}

export interface CameraPathSpec {
  kind: 'orbit-sweep' | 'zoom' | 'keyframes';
  base?: Record<string, unknown> & { azDeg?: number; inclDeg?: number };
  azDegPerFrame?: number;
  inclAmpDeg?: number;
  inclRadPerFrame?: number;
  zoomFrom?: number;
  zoomTo?: number;
  file?: string;
}

export interface FrameSample {
  rafMs: number;
  rendered: boolean;
  cpuMs: number;
  cpuStages?: Record<string, number>;
  gpu?: { gpuSpanMs: number; subpasses?: Record<string, number | undefined> } | null;
}

export interface RunSummary {
  ticks: number;
  renderedFrames: number;
  coalescedFrames: number;
  gpuSamples: number;
  longTasksOver50Ms: number;
  cpuMs: Stat;
  gpuSpanMs: Stat;
  presentedIntervalMs: Stat;
  frameCostP50Ms: number;
  frameCostP95Ms: number;
  projectedP95Ms: number;
  bound: 'gpu' | 'cpu';
  passes: Record<string, Stat>;
  familiesP50Ms: Record<string, number>;
  cpuStages: Record<string, Stat>;
  repeats?: number;
  spreadMs?: number;
  noiseMs?: number;
  repeatCostsMs?: number[];
}

export interface Budgets {
  tiers: Record<
    string,
    { budgetMs: number; hostSlowdown: number; informational?: boolean; regressionFraction?: number } & Record<string, unknown>
  >;
  scenarios: Record<string, { path: CameraPathSpec } & Record<string, unknown>>;
  gate: { regressionFraction: number; regressionFloorMs: number; noiseMultiplier: number };
  run: { settleFrames: number; measureFrames: number };
}

export interface Results {
  scenarios: Record<string, Record<string, RunSummary>>;
}

export type GateStatus = 'pass' | 'open-miss' | 'newly-broken' | 'regression';

export interface GateCell {
  scenario: string;
  tier: string;
  budgetMs: number;
  costMs: number;
  baselineMs: number | null;
  allowanceMs: number | null;
  status: GateStatus;
  informational: boolean;
}

export const SUBPASS_TO_PASS: Readonly<Record<string, string>>;
export const PASS_FAMILY: Readonly<Record<string, string>>;
export function percentile(values: readonly number[], q: number): number;
export function cameraPath(
  path: CameraPathSpec,
  n: number,
  keyframes?: readonly Record<string, unknown>[] | null,
): Record<string, unknown>[];
export function summariseRun(
  frames: readonly FrameSample[],
  opts?: { hostSlowdown?: number; longTasksOver50Ms?: number },
): RunSummary;
export function combineRepeats(summaries: readonly RunSummary[]): RunSummary;
export function gate(
  results: Results,
  budgets: Budgets,
  baseline?: Results | null,
): { ok: boolean; met: number; total: number; cells: GateCell[] };

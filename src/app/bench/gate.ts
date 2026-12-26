import { GATE, SCENES, type GateSpec } from './scenarios';
import type { BenchmarkReport, GateRecord, RunRecord } from './schema';
import { PASS_BUCKETS, distribution, missedRefreshes } from './stats';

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

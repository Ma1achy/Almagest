// Pure half of the perf harness (track P): camera paths, frame statistics and the budget gate.
// No browser, GPU or filesystem here, so the unit suite covers it (tests/unit/perf-gate.test.ts).
// run.mjs drives the browser and feeds the samples in.

/** Linear-interpolated quantile; 0 for an empty series. */
export function percentile(values, q) {
  if (!values || values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(sorted.length - 1, lo + 1);
  return sorted[lo] * (1 - (pos - lo)) + sorted[hi] * (pos - lo);
}

const round3 = (x) => Math.round(x * 1000) / 1000;

/**
 * Camera patches for frames 0..n-1 of a scenario path. Keyframe paths ping-pong so a short
 * frozen trajectory covers any frame count without a jump.
 */
export function cameraPath(path, n, keyframes = null) {
  // A held keyframe (the frozen S6 path repeats some) leaves the session clean, so it would read
  // as a coalesced frame; drop consecutive repeats.
  if (keyframes) {
    keyframes = keyframes.filter(
      (k, i) => i === 0 || JSON.stringify(k) !== JSON.stringify(keyframes[i - 1]),
    );
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    if (path.kind === 'orbit-sweep') {
      out.push({
        ...path.base,
        azDeg: path.base.azDeg + i * path.azDegPerFrame,
        inclDeg: path.base.inclDeg + Math.sin(i * path.inclRadPerFrame) * path.inclAmpDeg,
      });
    } else if (path.kind === 'zoom') {
      // Exponential there and back, so each frame changes the view by the same ratio.
      const half = Math.max(1, Math.floor(n / 2));
      const t = i <= half ? i / half : (n - 1 - i) / Math.max(1, n - 1 - half);
      out.push({ ...path.base, zoom: path.zoomFrom * Math.pow(path.zoomTo / path.zoomFrom, t) });
    } else if (path.kind === 'keyframes') {
      if (!keyframes || keyframes.length === 0) throw new Error('keyframes path needs its frames');
      const period = Math.max(1, 2 * (keyframes.length - 1));
      const k = i % period;
      out.push({ ...keyframes[k < keyframes.length ? k : period - k] });
    } else {
      throw new Error(`Unknown camera path kind '${path.kind}'`);
    }
  }
  return out;
}

/**
 * FrameTelemetry.gpuPasses.subpasses keys, named by the J2 pass graph (gpu/frame-graph.ts) pass
 * that writes their timestamp slots. Keys not listed here (passes a later step adds) are kept
 * under their own name rather than dropped.
 */
export const SUBPASS_TO_PASS = Object.freeze({
  lodSpawnMs: 'lod-spawn',
  clearMs: 'clear-tiles',
  extSplatMs: 'ext-volume-splat',
  extResolveMs: 'ext-volume-resolve',
  cullCountMs: 'cull-count',
  precomputeLightMs: 'splat-lighting',
  prefixMs: 'prefix-tiles',
  scatterMs: 'scatter-tiles',
  sortMs: 'sort-tiles',
  rasterTilesMs: 'raster-tiles',
  filterRasterMs: 'filter-raster',
  filterSceneMs: 'filter-scene',
  filterTelescopeMs: 'filter-telescope',
  sceneMs: 'scene',
  telescopeMs: 'telescope',
  godRayMarchMs: 'god-ray-march',
  godRayBilateralMs: 'god-ray-bilateral',
  autoExposureMs: 'auto-exposure',
  composeSkyMs: 'compose-display',
});

/** The cost families P1 ranks wins by. Every pass belongs to exactly one. */
export const PASS_FAMILY = Object.freeze({
  'lod-spawn': 'lod-spawn',
  'clear-tiles': 'tile-sort-raster',
  'cull-count': 'tile-sort-raster',
  'prefix-tiles': 'tile-sort-raster',
  'scatter-tiles': 'tile-sort-raster',
  'sort-tiles': 'tile-sort-raster',
  'raster-tiles': 'tile-sort-raster',
  'filter-raster': 'tile-sort-raster',
  'filter-scene': 'display',
  'filter-telescope': 'display',
  scene: 'display',
  telescope: 'display',
  'ext-volume-splat': 'extinction-volume',
  'ext-volume-resolve': 'extinction-volume',
  'splat-lighting': 'volumetric-lighting',
  'god-ray-march': 'volumetric-lighting',
  'god-ray-bilateral': 'volumetric-lighting',
  'auto-exposure': 'display',
  'compose-display': 'display',
});

function stat(values) {
  return { p50: round3(percentile(values, 0.5)), p95: round3(percentile(values, 0.95)), n: values.length };
}

/**
 * Summarise one scenario run. `frames` holds one entry per rAF tick of the measurement window:
 * { rafMs, rendered, cpuMs, cpuStages, gpu } where `gpu` is set only on ticks that delivered a
 * newly decoded timestamp sample (FrameTelemetry.gpuPasses changed identity).
 */
export function summariseRun(frames, { hostSlowdown = 1, longTasksOver50Ms = 0 } = {}) {
  const rendered = frames.filter((f) => f.rendered);
  const cpu = rendered.map((f) => f.cpuMs);
  const gpuFrames = frames.filter((f) => f.gpu);
  const gpuSpan = gpuFrames.map((f) => f.gpu.gpuSpanMs);

  const intervals = [];
  let prev = null;
  for (const f of frames) {
    if (!f.rendered) continue;
    if (prev !== null) intervals.push(f.rafMs - prev);
    prev = f.rafMs;
  }

  const passSeries = {};
  for (const f of gpuFrames) {
    for (const [key, ms] of Object.entries(f.gpu.subpasses ?? {})) {
      const name = SUBPASS_TO_PASS[key] ?? key;
      (passSeries[name] ??= []).push(ms ?? 0);
    }
  }
  const passes = {};
  const families = {};
  for (const [name, series] of Object.entries(passSeries)) {
    passes[name] = stat(series);
    const fam = PASS_FAMILY[name] ?? 'other';
    families[fam] = round3((families[fam] ?? 0) + passes[name].p50);
  }

  const stageSeries = {};
  for (const f of rendered) {
    for (const [key, ms] of Object.entries(f.cpuStages ?? {})) (stageSeries[key] ??= []).push(ms);
  }
  const cpuStages = Object.fromEntries(Object.entries(stageSeries).map(([k, v]) => [k, stat(v)]));

  const cpuStat = stat(cpu);
  const gpuStat = stat(gpuSpan);
  const frameCostP50Ms = Math.max(cpuStat.p50, gpuStat.p50);
  const frameCostP95Ms = Math.max(cpuStat.p95, gpuStat.p95);
  return {
    ticks: frames.length,
    renderedFrames: rendered.length,
    coalescedFrames: frames.length - rendered.length,
    gpuSamples: gpuFrames.length,
    longTasksOver50Ms,
    cpuMs: cpuStat,
    gpuSpanMs: gpuStat,
    presentedIntervalMs: stat(intervals),
    frameCostP50Ms: round3(frameCostP50Ms),
    frameCostP95Ms: round3(frameCostP95Ms),
    projectedP95Ms: round3(frameCostP95Ms * hostSlowdown),
    bound: gpuStat.p95 >= cpuStat.p95 ? 'gpu' : 'cpu',
    passes,
    familiesP50Ms: families,
    cpuStages,
  };
}

/**
 * Combine repeats of one scenario/tier: the median run's cost, the spread, and the noise used by
 * the gate, which is the median absolute deviation so one disturbed repeat cannot widen the band.
 */
export function combineRepeats(summaries) {
  const costs = summaries.map((s) => s.projectedP95Ms).sort((a, b) => a - b);
  const median = percentile(costs, 0.5);
  const noiseMs = percentile(costs.map((c) => Math.abs(c - median)), 0.5);
  const pick = summaries.reduce((best, s) =>
    Math.abs(s.projectedP95Ms - median) < Math.abs(best.projectedP95Ms - median) ? s : best,
  );
  return {
    ...pick,
    repeats: summaries.length,
    projectedP95Ms: round3(median),
    spreadMs: round3(costs[costs.length - 1] - costs[0]),
    noiseMs: round3(noiseMs),
    repeatCostsMs: costs.map(round3),
  };
}

/**
 * Gate one result set against the budgets and, when given, a baseline result set. Statuses:
 * `pass` (within budget, no regression), `open-miss` (over budget, and so was the baseline or
 * there is no baseline), `newly-broken` (baseline met the budget, this does not) and
 * `regression` (cost rose beyond the noise band). Only the last two fail the gate.
 */
export function gate(results, budgets, baseline = null) {
  const g = budgets.gate;
  const cells = [];
  for (const [scenario, byTier] of Object.entries(results.scenarios)) {
    for (const [tier, summary] of Object.entries(byTier)) {
      const budgetMs = budgets.tiers[tier]?.budgetMs;
      if (budgetMs === undefined) throw new Error(`No budget for tier '${tier}'`);
      const informational = Boolean(budgets.tiers[tier].informational);
      const cost = summary.projectedP95Ms;
      const base = baseline?.scenarios?.[scenario]?.[tier] ?? null;
      const within = cost <= budgetMs;
      let status = within ? 'pass' : 'open-miss';
      let allowanceMs = null;
      if (base) {
        allowanceMs = round3(
          Math.max(
            (budgets.tiers[tier].regressionFraction ?? g.regressionFraction) * base.projectedP95Ms,
            // The floor is in device ms, so a projected tier scales it with its slowdown.
            g.regressionFloorMs * (budgets.tiers[tier].hostSlowdown ?? 1),
            g.noiseMultiplier * (base.noiseMs ?? base.spreadMs ?? 0),
          ),
        );
        if (!within && base.projectedP95Ms <= budgetMs) status = 'newly-broken';
        else if (cost > base.projectedP95Ms + allowanceMs) status = 'regression';
      }
      cells.push({
        scenario,
        tier,
        budgetMs,
        costMs: cost,
        baselineMs: base ? base.projectedP95Ms : null,
        allowanceMs,
        status,
        informational,
      });
    }
  }
  // Informational tiers show what a visible cut would buy; they never gate and never count.
  const gated = cells.filter((c) => !c.informational);
  const failed = gated.filter((c) => c.status === 'newly-broken' || c.status === 'regression');
  return {
    ok: failed.length === 0,
    met: gated.filter((c) => c.status === 'pass').length,
    total: gated.length,
    cells,
  };
}

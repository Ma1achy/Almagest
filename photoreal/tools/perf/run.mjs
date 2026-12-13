#!/usr/bin/env node
// Perf harness and gate (track P, step P1).
//
//   npm run perf -- [--scenarios orbit,fly] [--tiers desktop,mobile] [--repeat 3]
//   npm run perf:gate                      # same run, then gate against tools/perf/baseline.json
//
// Builds the current tree, serves it, and drives the J1 headless entry (headless.html,
// window.__galaxySession) in Chrome: per scenario and tier it settles at the start camera, then
// moves the camera along the scenario's path for `measureFrames` animation frames while the
// entry's own frame loop renders, and records CPU render ms, timestamp-query GPU span and
// per-pass GPU ms (named by the J2 pass graph), presented intervals, coalesced frames and long
// tasks. Budgets, paths and the gate rule live in budgets.json; statistics in gate.mjs.
//
// GPU timing holds the shared GPU lock (the mkdir protocol of Galaxy-JEPA
// tools/realism_loop/golden.py), named by --gpu-lock or GALAXY_GPU_LOCK. Without one the run
// refuses to start unless --no-lock is given, and the results then say so. Never run this while
// holding the lock for `golden.py check`, which takes the same lock.
//
// Results go to tools/perf/results/<sha12>.json (the last commit touching the renderer source; a dirty tree is refused
// unless --allow-dirty, which suffixes the name). --gate exits 1 when a budget is newly broken or
// a cost regresses beyond the noise band; open misses are reported and do not fail on their own.
// --write-baseline also copies the results to tools/perf/baseline.json.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { cameraPath, combineRepeats, gate, summariseRun } from './gate.mjs';
import { acquireLock, buildAndServe } from './lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '../..');
const BUDGETS_PATH = path.join(HERE, 'budgets.json');
const RESULTS_DIR = path.join(HERE, 'results');
const BASELINE_PATH = path.join(HERE, 'baseline.json');

function parseArgs(argv) {
  const opts = {
    scenarios: null, tiers: null, repeat: null, frames: null, gate: false, baseline: BASELINE_PATH,
    gpuLock: process.env.GALAXY_GPU_LOCK ?? null, noLock: false, allowDirty: false, out: null,
    url: null, writeBaseline: false, headed: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      return argv[++i];
    };
    if (a === '--scenarios') opts.scenarios = next().split(',');
    else if (a === '--tiers') opts.tiers = next().split(',');
    else if (a === '--repeat') opts.repeat = Math.max(1, Number.parseInt(next(), 10));
    else if (a === '--frames') opts.frames = Math.max(16, Number.parseInt(next(), 10));
    else if (a === '--gate') opts.gate = true;
    else if (a === '--baseline') opts.baseline = path.resolve(next());
    else if (a === '--gpu-lock') opts.gpuLock = next();
    else if (a === '--no-lock') opts.noLock = true;
    else if (a === '--allow-dirty') opts.allowDirty = true;
    else if (a === '--out') opts.out = path.resolve(next());
    else if (a === '--url') opts.url = next();
    else if (a === '--write-baseline') opts.writeBaseline = true;
    else if (a === '--headed') opts.headed = true;
    else throw new Error(`Unknown argument ${a}`);
  }
  return opts;
}

// ---------------------------------------------------------------- provenance

function git(...args) {
  return execFileSync('git', args, { cwd: PKG, encoding: 'utf8' }).trim();
}

function sourceIdentity() {
  return {
    commit: git('rev-parse', 'HEAD'),
    branch: git('rev-parse', '--abbrev-ref', 'HEAD'),
    // Tree hashes identify the renderer source independently of harness-only commits.
    srcTree: git('rev-parse', 'HEAD:photoreal/src'),
    srcCommit: git('log', '-1', '--format=%H', '--', 'src', 'index.html', 'headless.html'),
    dirty: git('status', '--porcelain', '--', '.').length > 0,
  };
}

// ---------------------------------------------------------------- in-page measurement

// Runs inside the headless entry. Its own animation-frame loop renders (session.advance +
// session.frame), so coalescing and spawn budgets behave as in the app. Each tick waits for a
// macrotask after the rAF callbacks, so the telemetry read belongs to that tick's frame.
async function measureInPage(job) {
  const s = window.__galaxySession;
  s.setScene(job.scene);
  s.setInstrument(job.instrument);
  s.setCameraMode(job.cameraMode);
  s.setCamera(job.cameras[0]);
  const tick = () =>
    new Promise((resolve) => requestAnimationFrame((t) => setTimeout(() => resolve(t), 0)));
  for (let k = 0; k < job.settleFrames; k++) await tick();

  let longTasks = 0;
  let observer = null;
  try {
    observer = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (e.duration > 50) longTasks++;
    });
    observer.observe({ type: 'longtask' });
  } catch {
    observer = null;
  }

  let prevTel = s.telemetry();
  let prevGpu = prevTel?.gpuPasses ?? null;
  const frames = [];
  for (let i = 0; i < job.cameras.length; i++) {
    s.setCamera(job.cameras[i]);
    const rafMs = await tick();
    const tel = s.telemetry();
    const rendered = tel !== null && tel !== prevTel;
    const gpu = tel?.gpuPasses && tel.gpuPasses !== prevGpu ? tel.gpuPasses : null;
    frames.push({
      rafMs,
      rendered,
      cpuMs: rendered ? tel.frameMs : 0,
      cpuStages: rendered ? tel.cpuStages : undefined,
      gpu: gpu ? { gpuSpanMs: gpu.gpuSpanMs, subpasses: gpu.subpasses } : null,
      activeSplats: tel?.activeSplatCount ?? 0,
      spawns: rendered ? tel.hierarchy?.spawnsThisFrame ?? 0 : 0,
    });
    prevTel = tel;
    if (tel?.gpuPasses) prevGpu = tel.gpuPasses;
  }
  observer?.disconnect();
  const last = s.telemetry();
  let adapter = null;
  const info = (await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }))?.info;
  if (info) adapter = { vendor: info.vendor, architecture: info.architecture, description: info.description };
  return {
    frames,
    longTasks: observer ? longTasks : null,
    hasTimestampQuery: Boolean(last?.hasTimestampQuery),
    backend: last?.backend ?? null,
    activeSplatsLast: last?.activeSplatCount ?? 0,
    baseSplatCount: last?.baseSplatCount ?? 0,
    canvas: { width: document.getElementById('galaxy-canvas')?.width, height: document.getElementById('galaxy-canvas')?.height },
    dpr: window.devicePixelRatio,
    adapter,
  };
}

// ---------------------------------------------------------------- main

async function main() {
  const opts = parseArgs(process.argv);
  const budgetsRaw = fs.readFileSync(BUDGETS_PATH);
  const budgets = JSON.parse(budgetsRaw);
  const scenarioIds = opts.scenarios ?? Object.keys(budgets.scenarios);
  const tierIds = opts.tiers ?? Object.keys(budgets.tiers).filter((t) => !budgets.tiers[t].informational);
  for (const id of scenarioIds) if (!budgets.scenarios[id]) throw new Error(`Unknown scenario '${id}'`);
  for (const id of tierIds) if (!budgets.tiers[id]) throw new Error(`Unknown tier '${id}'`);
  const measureFrames = opts.frames ?? budgets.run.measureFrames;
  // A gate compares medians of repeats, as the baseline does: one disturbed repeat is not a regression.
  opts.repeat ??= opts.gate ? 3 : 1;

  const source = sourceIdentity();
  if (source.dirty && !opts.allowDirty) {
    throw new Error('photoreal/ has uncommitted changes; commit them or pass --allow-dirty (stamped).');
  }
  if (!opts.gpuLock && !opts.noLock) {
    throw new Error('No GPU lock: pass --gpu-lock <dir> or set GALAXY_GPU_LOCK (or --no-lock, stamped).');
  }

  const app = opts.url ? { url: opts.url, async close() {} } : await buildAndServe();
  // The lock is held per scenario and tier, so other agents' GPU work can interleave a long run.
  let lock = null;
  const onSignal = (sig) => {
    lock?.release();
    process.exit(128 + (sig === 'SIGINT' ? 2 : 15));
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);

  let browser;
  const raw = {};
  const meta = {};
  try {
    browser = await chromium.launch({
      channel: 'chrome',
      headless: !opts.headed,
      args: [
        '--enable-unsafe-webgpu',
        // Unquantised timestamp queries; without it Chrome rounds them to 100 us.
        '--enable-webgpu-developer-features',
        '--use-angle=metal',
        '--ignore-gpu-blocklist',
        '--enable-gpu-rasterization',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows',
      ],
    });
    // The first page of a browser session runs cold (shader and pipeline caches); one discarded
    // load keeps it out of the first measured repeat.
    {
      lock = opts.noLock ? null : await acquireLock(path.resolve(opts.gpuLock));
      const context = await browser.newContext({ viewport: { width: 640, height: 360 } });
      try {
        const page = await context.newPage();
        await page.goto(new URL('headless.html', app.url).href, { waitUntil: 'networkidle' });
        await page.waitForFunction(() => Boolean(window.__galaxySession), null, { timeout: 30000 });
        await page.evaluate(async (n) => {
          for (let k = 0; k < n; k++) await new Promise((r) => requestAnimationFrame(r));
        }, budgets.run.settleFrames);
      } finally {
        await context.close();
        lock?.release();
        lock = null;
      }
    }
    for (const scenarioId of scenarioIds) {
      const sc = budgets.scenarios[scenarioId];
      const keyframes = sc.path.kind === 'keyframes'
        ? JSON.parse(fs.readFileSync(path.join(HERE, sc.path.file), 'utf8')).frames
        : null;
      const cameras = cameraPath(sc.path, measureFrames, keyframes);
      for (const tierId of tierIds) {
        const tier = budgets.tiers[tierId];
        const runs = [];
        lock = opts.noLock ? null : await acquireLock(path.resolve(opts.gpuLock));
        try {
          for (let r = 0; r < opts.repeat; r++) {
            lock?.touch();
            const context = await browser.newContext({
              viewport: tier.viewport,
              deviceScaleFactor: tier.deviceScaleFactor,
              isMobile: Boolean(tier.isMobile),
              hasTouch: Boolean(tier.isMobile),
            });
            try {
              const page = await context.newPage();
              const errors = [];
              page.on('pageerror', (e) => errors.push(String(e)));
              page.on('console', (m) => {
                if (m.type() === 'error') errors.push(`${m.text()} ${m.location()?.url ?? ''}`);
              });
              await page.goto(new URL('headless.html', app.url).href, { waitUntil: 'networkidle' });
              await page.waitForFunction(() => Boolean(window.__galaxySession), null, { timeout: 30000 });
              const scene = {
                preset: sc.scene.preset,
                params: { ...(sc.scene.params ?? {}), ...(tier.sceneParams ?? {}) },
              };
              const res = await page.evaluate(measureInPage, {
                scene,
                instrument: sc.instrument ?? {},
                cameraMode: sc.cameraMode,
                cameras,
                settleFrames: budgets.run.settleFrames,
              });
              if (errors.length) throw new Error(`${scenarioId}/${tierId}: page errors:\n${errors.join('\n')}`);
              if (res.backend !== 'webgpu') throw new Error(`${scenarioId}/${tierId}: backend ${res.backend}`);
              const summary = summariseRun(res.frames, {
                hostSlowdown: tier.hostSlowdown,
                longTasksOver50Ms: res.longTasks ?? 0,
              });
              // Validate every repeat. A single tier-level canvas sample can
              // hide later resizes, and zero GPU samples would gate on CPU alone.
              if (res.canvas.width !== tier.viewport.width || res.canvas.height !== tier.viewport.height ||
                  res.dpr !== tier.deviceScaleFactor) {
                throw new Error(`${scenarioId}/${tierId}: unexpected canvas ${JSON.stringify(res.canvas)} DPR ${res.dpr}`);
              }
              if (!res.hasTimestampQuery || !summary.gpuSamples || !summary.gpuSpanMs.p95) {
                throw new Error(`${scenarioId}/${tierId}: unsupported GPU timing`);
              }
              summary.activeSplatsLast = res.activeSplatsLast;
              summary.baseSplatCount = res.baseSplatCount;
              summary.spawnFrames = res.frames.filter((f) => f.spawns > 0).length;
              runs.push(summary);
              meta.adapter ??= res.adapter;
              meta.hasTimestampQuery ??= res.hasTimestampQuery;
              (meta.canvas ??= {})[tierId] = { ...res.canvas, dpr: res.dpr };
              console.error(
                `[perf] ${scenarioId}/${tierId} #${r + 1}: cost p95 ${summary.frameCostP95Ms} ms ` +
                  `(cpu p95 ${summary.cpuMs.p95}, gpu p95 ${summary.gpuSpanMs.p95}, ${summary.bound}-bound; ` +
                  `${summary.gpuSamples} gpu samples, ${summary.coalescedFrames} coalesced, ` +
                  `${summary.longTasksOver50Ms} long tasks)`,
              );
            } finally {
              await context.close();
            }
          }
        } finally {
          lock?.release();
          lock = null;
        }
        (raw[scenarioId] ??= {})[tierId] = runs;
      }
    }
  } finally {
    await browser?.close();
    lock?.release();
    await app.close();
  }

  const scenarios = {};
  for (const [sid, byTier] of Object.entries(raw)) {
    scenarios[sid] = {};
    for (const [tid, runs] of Object.entries(byTier)) scenarios[sid][tid] = combineRepeats(runs);
  }
  const results = {
    version: 1,
    source,
    budgetsSha256: createHash('sha256').update(budgetsRaw).digest('hex'),
    timestampUtc: new Date().toISOString(),
    host: {
      cpu: os.cpus()[0]?.model ?? null,
      loadAvg: os.loadavg().map((x) => Math.round(x * 100) / 100),
      browser: browser?.version() ?? null,
      ...meta,
    },
    // Whether the lock was held, not where it lives: results are committed to a public repo.
    gpuLock: opts.noLock ? 'none' : 'held',
    measureFrames,
    settleFrames: budgets.run.settleFrames,
    repeat: opts.repeat,
    scenarios,
  };
  const evaluation = gate(results, budgets, null);
  results.budgets = evaluation;

  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  // Named by the renderer source commit: harness-only commits do not change what is measured.
  const outPath = opts.out ?? path.join(RESULTS_DIR, `${source.srcCommit.slice(0, 12)}${source.dirty ? '-dirty' : ''}.json`);
  fs.writeFileSync(outPath, `${JSON.stringify(results, null, 2)}\n`);
  if (opts.writeBaseline) fs.writeFileSync(BASELINE_PATH, `${JSON.stringify(results, null, 2)}\n`);
  console.error(`[perf] results: ${outPath}`);

  const table = (ev) =>
    ev.cells.map((c) =>
      `  ${c.scenario.padEnd(11)} ${c.tier.padEnd(8)} ${String(c.costMs).padStart(8)} ms / ${c.budgetMs} ms` +
        `${c.baselineMs !== null ? `  (baseline ${c.baselineMs} +${c.allowanceMs})` : ''}  ${c.status}`,
    ).join('\n');

  if (opts.gate) {
    if (!fs.existsSync(opts.baseline)) throw new Error(`No baseline at ${opts.baseline}`);
    const baseline = JSON.parse(fs.readFileSync(opts.baseline, 'utf8'));
    if (JSON.stringify(baseline.host?.adapter) !== JSON.stringify(results.host.adapter)) {
      console.error('[perf] warning: the baseline was measured on another adapter; regressions are not comparable.');
    }
    const ev = gate(results, budgets, baseline);
    console.log(`Perf gate against renderer ${baseline.source?.srcCommit?.slice(0, 12)}: ${ev.ok ? 'PASS' : 'FAIL'} (${ev.met}/${ev.total} budgets met)\n${table(ev)}`);
    if (!ev.ok) process.exitCode = 1;
  } else {
    console.log(`Budgets: ${evaluation.met}/${evaluation.total} met\n${table(evaluation)}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

// The benchmark: started from the settings, runs with nothing of the
// interface but its bar, can be stopped at any time and hands over its
// report as a file. Everything stays on this device.

import { heard } from '../core/spawn';
import { gaveUp } from './say';
import { ASK_AGAIN_MS, BenchmarkRunner, CONSOLE_LINES, resumeFrom, type BenchCheckpoint } from '../app/bench/runner';
import { BrowserHost } from '../app/bench/browser-host';
import { SessionEngine } from '../app/bench/session-engine';
import { SUITES, findSuite, restrictSuite } from '../app/bench/scenarios';
import { BENCH_SCHEMA_VERSION, type BenchmarkReport } from '../app/bench/schema';
import type { RendererSession } from '../session/renderer-session';
import { downloadBlob } from './download';
import type { Digicam } from './digicam';

declare global {
  interface Window {
    /** The last finished report, for tools that drive the page. */
    /** `engine` drives the same scenes, looks and flights in lockstep for profiling scripts. */
    __galaxyBenchmark?: {report: BenchmarkReport | null; running: boolean; engine: SessionEngine};
  }
}

// A suite survives a page reload: after every run the state needed to
// continue is kept for this tab. A device the page cannot get back (Safari
// refuses a new adapter after a loss) reloads the page and resumes from the
// next run, at most MAX_RELOADS times; after that the partial report is kept.
const CHECKPOINT_KEY = 'almagest.benchmark.checkpoint';
// The run that is drawing now. Found next on reload, it means the system ended the page during it.
const STARTED_KEY = 'almagest.benchmark.started';
// One per optics mode lost, plus a second chance for the survey gate runs.
const MAX_RELOADS = 6;
// A fresh page has this long to get a graphics device before the suite ends.
const DEVICE_MS = 20000;
// A stop waits this long for the runner to end by itself: a lost device may never answer.
const STOP_MS = 6000;

function saveCheckpoint(checkpoint: BenchCheckpoint) {
  const store = (c: BenchCheckpoint) => sessionStorage.setItem(CHECKPOINT_KEY, JSON.stringify(c));
  try {
    store(checkpoint);
  } catch {
    // Over quota: keep the summaries and drop the per-frame tables.
    try { store({...checkpoint, runs: checkpoint.runs.map(r => ({...r, frames: null}))}); } catch { /* not resumable */ }
  }
}

function loadCheckpoint(): BenchCheckpoint | null {
  try {
    const text = sessionStorage.getItem(CHECKPOINT_KEY);
    const checkpoint = text ? JSON.parse(text) as BenchCheckpoint : null;
    // A page from another build wrote it: its records may not fit this report.
    if (checkpoint && checkpoint.schemaVersion !== BENCH_SCHEMA_VERSION) {
      clearCheckpoint();
      return null;
    }
    return checkpoint;
  } catch {
    return null;
  }
}

function clearCheckpoint() {
  try {
    sessionStorage.removeItem(CHECKPOINT_KEY);
    sessionStorage.removeItem(STARTED_KEY);
  } catch { /* unavailable */ }
}

/** Keep the screen on while the suite runs: a locked phone suspends the page. */
async function holdScreen(): Promise<{release(): void}> {
  const nav = navigator as Navigator & {wakeLock?: {request(type: 'screen'): Promise<{release(): Promise<void>}>}};
  let lock: {release(): Promise<void>} | null = null;
  let held = true;
  const request = async () => {
    try { lock = await nav.wakeLock?.request('screen') ?? null; } catch { lock = null; }
  };
  // The system drops the lock when the page is hidden; take it again on return.
  const again = () => { if (held && !document.hidden) heard(request(), 'The screen could not be kept on'); };
  document.addEventListener('visibilitychange', again);
  await request();
  return {release() {
    held = false;
    document.removeEventListener('visibilitychange', again);
    lock?.release().catch(() => { /* It is let go in any case. */ });
  }};
}

/**
 * The suite, cut down by `?benchScenes=`, `?benchOptics=` and `?benchCanvases=`
 * (comma lists) to profile one case.
 */
function suiteFor(id: string) {
  const params = new URLSearchParams(location.search);
  const list = (key: string) => params.get(key)?.split(',').map(x => x.trim()).filter(Boolean) ?? null;
  return restrictSuite(findSuite(id), {scenes: list('benchScenes'), optics: list('benchOptics'), canvases: list('benchCanvases')});
}

const minutes = (ms: number) => ms < 90000 ? `${Math.max(1, Math.round(ms / 1000))} s` : `${Math.round(ms / 60000)} min`;

export function installBenchmark(session: RendererSession, canvas: HTMLCanvasElement, ui: Digicam, draw: () => void, keepView: () => void = () => {}) {
  const engine = new SessionEngine(session, canvas);
  const state: {report: BenchmarkReport | null; running: boolean; engine: SessionEngine} = {report: null, running: false, engine};
  window.__galaxyBenchmark = state;
  let cancelled = false, stopped = () => {};
  // The last words of the console go into the report: they often name the fault.
  const said: string[] = [];
  for (const kind of ['error', 'warn'] as const) {
    const print = console[kind];
    console[kind] = (...words: unknown[]) => {
      said.push(`${new Date().toISOString()} ${kind}: ${words.map(w => w instanceof Error ? w.stack ?? w.message : String(w)).join(' ').slice(0, 600)}`);
      if (said.length > CONSOLE_LINES) said.shift();
      print.apply(console, words);
    };
  }
  const save = (report: BenchmarkReport) => downloadBlob(JSON.stringify(report, null, 1), `almagest-benchmark-${report.suite}-${report.createdAt.slice(0, 19).replace(/[:T]/g, '-')}.json`, 'application/json');
  /** Stands in place of the engine's own message while there is no device. */
  let ended: Digicam['fault'] = null;
  addEventListener('almagest:engine', () => { if (!ended) return; if (session.renderer.ready) ended = null; else { ui.fault = ended; ui.touch(); draw(); } });
  /** Works whatever the suite is doing, also while it waits for a device, and forgets the saved state at once. */
  const stop = () => {
    if (cancelled) return;
    cancelled = true;
    clearCheckpoint();
    if (ui.running) ui.running.text = 'Stopping';
    ui.touch(); draw();
    setTimeout(() => stopped(), STOP_MS);
  };
  const show = (text: string, share: number, stage?: string) => { ui.running = {text, share, stage, stop}; ui.touch(); draw(); };

  async function begin(suiteId: string, resume?: BenchCheckpoint, abortReason?: string) {
    if (state.running) return;
    const suite = suiteFor(suiteId);
    let checkpoint = resume;
    if (!resume) cancelled = false;
    ended = null;
    state.running = true;
    show(resume ? 'Going on after a reload' : 'Benchmark', 0);
    if (!resume) clearCheckpoint();
    const screen = await holdScreen();
    let report: BenchmarkReport;
    try {
      const runner = new BenchmarkRunner(new BrowserHost(session.renderer, session.backend), engine, {
        suite,
        resume,
        abortReason,
        recoveryWaitMs: Number(new URLSearchParams(location.search).get('benchRecoveryMs')) || undefined,
        consoleErrors: () => said,
        onCheckpoint: c => { checkpoint = c; if (!cancelled) saveCheckpoint(c); },
        onRunStart: id => {
          if (cancelled) return;
          try { sessionStorage.setItem(STARTED_KEY, JSON.stringify({createdAt: checkpoint?.createdAt ?? null, run: id})); } catch { /* not resumable */ }
        },
        cancelled: () => cancelled,
        onProgress: p => {
          // Started from a link or after a reload, the suite draws before the page's own first picture has come to rest.
          if (p.run > 0 || /(flight|hold)$/.test(p.stage)) ui.reveal();
          if (!cancelled) show(`${Math.min(p.run + 1, p.runs)} of ${p.runs}, ${minutes(p.remainingMs)} left`, p.fraction, p.stage);
        },
      });
      const forced = new Promise<BenchmarkReport>(resolve => { stopped = () => resolve(runner.abandon()); });
      report = state.report = await Promise.race([runner.run(), forced]);
    } finally {
      screen.release();
      state.running = false;
      ui.running = null;
      ui.touch();
      draw();
    }
    stopped = () => {};
    const next = cancelled ? null : resumeFrom(report, checkpoint);
    if (next && next.reloads <= MAX_RELOADS && !abortReason) {
      // This page cannot get a graphics device back; a fresh page usually can.
      next.deviceEvents.push({t: state.report.durationMs, at: new Date().toISOString(), run: null, kind: 'reload',
        reason: report.aborted});
      saveCheckpoint(next);
      keepView();
      location.reload();
      return;
    }
    clearCheckpoint();
    if (abortReason && !cancelled) {
      // Nothing can be drawn: the message stays, with the file to take along before the browser is closed.
      ui.fault = ended = {text: abortReason, label: 'Save report', retry: () => save(report)};
      ui.console.error(abortReason, { label: 'Save report', act: () => save(report), actionId: 'bench-report' });
      ui.touch(); draw();
      return;
    }
    save(report);
    ui.wake();
    ui.tell(`${report.cancelled ? 'Stopped' : 'Done'}: ${report.summary.ok} of ${report.summary.runs}, file saved`, report.completed ? 'green' : 'amber', 8000);
    draw();
  }

  /** begin(), for who does not wait for it. An error of our own ends it: that is said, and what was measured can still be saved. */
  function launch(...of: Parameters<typeof begin>) {
    const before = state.report;
    heard(begin(...of).catch((error: unknown) => {
      state.running = false; ui.running = null;
      const report = state.report === before ? null : state.report;
      if (report) {
        ui.fault = ended = {text: 'The benchmark broke off. Its report can be saved.', label: 'Save report', retry: () => save(report)};
        ui.console.error('The benchmark broke off. Its report can be saved.', { label: 'Save report', act: () => save(report), actionId: 'bench-report' });
      }
      else ui.console.error('The benchmark broke off');
      ui.touch(); draw();
      throw error;
    }), 'The benchmark ended in an error');
  }

  // A checkpoint means this tab reloaded mid-suite, on purpose or because the
  // page was ended. Continue it rather than opening the dialog.
  const saved = loadCheckpoint();
  const flag = new URLSearchParams(location.search).get('benchmark');
  if (saved && SUITES.some(s => s.id === saved.suite)) {
    try {
      const started = JSON.parse(sessionStorage.getItem(STARTED_KEY) ?? 'null') as {createdAt: string | null; run: string} | null;
      if (started && (started.createdAt === null || started.createdAt === saved.createdAt)) saved.inProgress = started.run;
    } catch { /* no marker */ }
    const last = saved.deviceEvents.at(-1);
    if (last?.kind !== 'reload') {
      saved.reloads++;
      saved.deviceEvents.push({t: saved.elapsedMs, at: new Date().toISOString(), run: null, kind: 'reload',
        reason: 'the page reloaded during the run'});
    }
    const reason = saved.reloads > MAX_RELOADS ? `stopped after ${saved.reloads} page reloads` : undefined;
    // Let the fresh page connect its device first, so startup is not logged as a loss.
    const start = performance.now();
    // It counts as running from here on: until it has ended, the page reloads only when the benchmark says so (app/boot.ts).
    state.running = true;
    const go = (reason?: string) => { state.running = false; launch(saved.suite, saved, reason); };
    show('Going on after a reload', 0);
    let asked = 0, since = start;
    const ready = () => {
      const now = performance.now();
      if (!session.renderer.ready && asked < ASK_AGAIN_MS.length && now - since > ASK_AGAIN_MS[asked]! && engine.askAgain()) { asked++; since = now; }
      if (session.renderer.ready || cancelled) go(reason);
      // Drawing on without a device would only end in the next reload.
      else if (now - start > DEVICE_MS) go(gaveUp(navigator.userAgent));
      else requestAnimationFrame(ready);
    };
    requestAnimationFrame(ready);
  } else if (flag && SUITES.some(x => x.id === flag)) requestAnimationFrame(() => launch(flag));
  return {suites: SUITES.map(x => [x.id, x.label] as [string, string]), run: (id: string) => launch(id)};
}

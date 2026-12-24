// Benchmark dialog: pick a suite, see the estimate, run with the GUI hidden,
// cancel at any time, then read a short summary and download the JSON
// report. Everything stays on this device: the report is a local download.

import { estimateDurationMs, resumeFrom, runBenchmark, type BenchCheckpoint } from '../bench/runner';
import { BrowserHost } from '../bench/browser-host';
import { SessionEngine } from '../bench/session-engine';
import { SUITES, findSuite, planRuns, restrictSuite } from '../bench/scenarios';
import { BENCH_SCHEMA_VERSION, type BenchmarkReport } from '../bench/schema';
import type { RendererSession } from '../session/renderer-session';
import { downloadBlob } from './capture';
import { element } from './fields';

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
const CHECKPOINT_KEY = 'rosse.benchmark.checkpoint';
// The run that is drawing now. Found next on reload, it means the system ended the page during it.
const STARTED_KEY = 'rosse.benchmark.started';
// One per optics mode lost, plus a second chance for the survey gate runs.
const MAX_RELOADS = 6;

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
  const again = () => { if (held && !document.hidden) void request(); };
  document.addEventListener('visibilitychange', again);
  await request();
  return {release() {
    held = false;
    document.removeEventListener('visibilitychange', again);
    void lock?.release().catch(() => {});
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
const fixed = (x: number | null | undefined, digits = 1) => x === null || x === undefined ? '—' : x.toFixed(digits);

export function installBenchmark(session: RendererSession, canvas: HTMLCanvasElement, viewportRoot: HTMLElement,
                                 setAllGuiVisible: (visible: boolean) => void, keepView: () => void = () => {}) {
  const engine = new SessionEngine(session, canvas);
  const state: {report: BenchmarkReport | null; running: boolean; engine: SessionEngine} = {report: null, running: false, engine};
  window.__galaxyBenchmark = state;

  const dialog = element('dialog', 'benchmark-dialog');
  dialog.id = 'benchmark-dialog';
  dialog.setAttribute('aria-labelledby', 'benchmark-title');
  const header = element('div', 'help-header');
  const title = element('h2', '', 'Benchmark');
  title.id = 'benchmark-title';
  const close = element('button', 'icon-btn', '×');
  close.type = 'button';
  close.ariaLabel = 'Close benchmark';
  close.onclick = () => dialog.close();
  header.append(title, close);
  const body = element('div', 'benchmark-body');
  dialog.append(header, body);
  viewportRoot.after(dialog);

  // Shown over the scene while the GUI is hidden. It also absorbs pointer
  // input so a stray drag cannot move the scripted camera.
  const veil = element('div', 'benchmark-veil');
  veil.hidden = true;
  const pill = element('div', 'benchmark-progress');
  pill.setAttribute('role', 'status');
  const label = element('span', '', '');
  const bar = element('progress', '');
  bar.max = 1;
  const cancel = element('button', 'benchmark-button', 'Cancel');
  cancel.type = 'button';
  cancel.id = 'benchmark-cancel';
  pill.append(label, bar, cancel);
  veil.append(pill);
  viewportRoot.after(veil);

  let cancelled = false;
  cancel.onclick = () => { cancelled = true; label.textContent = 'Cancelling…'; };
  const keys = (e: KeyboardEvent) => {
    if (!state.running) return;
    // The scripted camera owns the scene; no shortcut may change it.
    e.stopImmediatePropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      cancel.click();
    }
  };
  window.addEventListener('keydown', keys, true);

  function button(text: string, action: () => void, id?: string) {
    const b = element('button', 'benchmark-button', text);
    b.type = 'button';
    if (id) b.id = id;
    b.onclick = action;
    return b;
  }

  function setup(preselect?: string) {
    body.replaceChildren();
    const intro = element('p', 'benchmark-note',
      'Renders a fixed set of scenes, flights and optics with full GPU profiling, then offers the results as a JSON file. ' +
      'Nothing is uploaded. Keep this window in front and leave the device alone while it runs.');
    const pick = element('select', '');
    pick.id = 'benchmark-suite';
    for (const suite of SUITES) {
      const option = element('option', '', suite.label);
      option.value = suite.id;
      pick.append(option);
    }
    if (preselect && SUITES.some(s => s.id === preselect)) pick.value = preselect;
    const estimate = element('p', 'benchmark-note', '');
    const update = () => {
      const suite = suiteFor(pick.value);
      const runs = planRuns(suite).length;
      estimate.textContent = `${runs} runs · about ${minutes(estimateDurationMs(suite, s => engine.poseCounts(s)))} ` +
        'at 60 fps; slower devices take longer.';
    };
    pick.onchange = update;
    update();
    const row = element('label', 'benchmark-row', 'Suite ');
    row.append(pick);
    const start = button('Start', () => void begin(pick.value), 'benchmark-start');
    body.append(intro, row, estimate, start);
    if (!session.renderer.ready || session.backend !== 'webgpu') {
      body.append(element('p', 'benchmark-note', 'WebGPU is unavailable, so only CPU timings will be recorded.'));
    }
  }

  function summary(report: BenchmarkReport) {
    body.replaceChildren();
    const d = report.device;
    const adapter = d.adapter ? [d.adapter.vendor, d.adapter.architecture, d.adapter.description].filter(Boolean).join(' · ') : d.backend;
    const status = report.cancelled ? 'Cancelled' : report.completed ? 'Complete' : report.aborted ? 'Stopped early' : 'Incomplete';
    const dl = element('dl', 'kv-grid');
    const add = (k: string, v: string) => dl.append(element('dt', '', k), element('dd', '', v));
    add('Status', `${status} · ${report.summary.ok} of ${report.summary.runs} runs in ${minutes(report.durationMs)}`);
    add('Device', adapter || 'Unknown');
    if (report.aborted) add('Stopped', report.aborted);
    const lost = report.deviceEvents.filter(e => e.kind === 'lost').length;
    if (lost || report.reloads) add('Graphics device', `lost ${lost}× · page reloaded ${report.reloads}×`);
    const limited = report.runs.filter(r => r.limit && r.status === 'skipped').length;
    if (limited) add('Skipped for this device', `${limited} runs (memory, GPU time or an earlier loss)`);
    add('Display', `${fixed(d.refreshHz, 0)} Hz · ${d.cssWidth}×${d.cssHeight} at ${d.devicePixelRatio}×`);
    for (const [group, fps] of Object.entries(report.summary.flightFpsByGroup)) add(`Flight fps, ${group}`, fixed(fps));
    const verdict = (pass: boolean | null) => pass === null ? 'not measured' : pass ? 'pass' : 'fail';
    for (const gate of [report.summary.gate, report.summary.gateDpr1]) {
      add(`60 fps gate (${gate.optics}, ${gate.canvas})`, verdict(gate.pass));
      for (const [group, g] of Object.entries(gate.groups)) {
        add(`Gate ${gate.canvas}, ${group}`, `${verdict(g.pass)} · p50 ${fixed(g.intervalP50Ms, 1)} ms · p95 ${fixed(g.intervalP95Ms, 1)} ms`);
      }
    }
    add('Heaviest GPU stage', report.summary.heaviestPass ?? '—');
    const o = report.profilingOverhead;
    if (o) add('Profiling cost', `${fixed(o.delta.cpuP50Ms, 2)} ms CPU · ${fixed(o.delta.submitToDoneP50Ms, 2)} ms to completion`);
    if (report.interrupted) add('Note', 'The page was hidden during the run; timings are not representative.');
    if (report.errors.length) add('Errors', String(report.errors.length));
    const name = `almagest-benchmark-${report.suite}-${report.createdAt.slice(0, 19).replace(/[:T]/g, '-')}.json`;
    const download = button('Download JSON', () =>
      downloadBlob(JSON.stringify(report, null, 1), name, 'application/json'), 'benchmark-download');
    body.append(dl, download, button('Run again', () => setup(report.suite)));
  }

  async function begin(suiteId: string, resume?: BenchCheckpoint, abortReason?: string) {
    if (state.running) return;
    const suite = suiteFor(suiteId);
    let checkpoint = resume;
    dialog.close();
    const wasHidden = viewportRoot.classList.contains('ui-cinema-hidden');
    setAllGuiVisible(false);
    cancelled = false;
    state.running = true;
    label.textContent = resume ? 'Resuming after a reload…' : 'Starting…';
    if (!resume) clearCheckpoint();
    const screen = await holdScreen();
    bar.value = 0;
    veil.hidden = false;
    try {
      state.report = await runBenchmark(new BrowserHost(session.renderer, session.backend), engine, {
        suite,
        resume,
        abortReason,
        recoveryWaitMs: Number(new URLSearchParams(location.search).get('benchRecoveryMs')) || undefined,
        onCheckpoint: c => { checkpoint = c; saveCheckpoint(c); },
        onRunStart: id => {
          try { sessionStorage.setItem(STARTED_KEY, JSON.stringify({createdAt: checkpoint?.createdAt ?? null, run: id})); } catch { /* not resumable */ }
        },
        cancelled: () => cancelled,
        onProgress: p => {
          bar.value = p.fraction;
          label.textContent = `${Math.min(p.run + 1, p.runs)}/${p.runs} · ${p.stage} · ${minutes(p.remainingMs)} left`;
        },
      });
    } finally {
      screen.release();
      state.running = false;
      veil.hidden = true;
      setAllGuiVisible(!wasHidden);
    }
    const next = resumeFrom(state.report, checkpoint);
    if (next && next.reloads <= MAX_RELOADS && !abortReason) {
      // This page cannot get a graphics device back; a fresh page usually can.
      next.deviceEvents.push({t: state.report.durationMs, at: new Date().toISOString(), run: null, kind: 'reload',
        reason: state.report.aborted});
      saveCheckpoint(next);
      label.textContent = 'Reloading to recover the graphics device…';
      veil.hidden = false;
      keepView();
      location.reload();
      return;
    }
    clearCheckpoint();
    summary(state.report);
    dialog.showModal();
  }

  function open(preselect?: string) {
    if (state.running) return;
    if (state.report && !preselect) summary(state.report);
    else setup(preselect);
    dialog.showModal();
  }

  const launcher = button('Run benchmark…', () => open(), 'btn-benchmark');
  document.querySelector('#performance-panel')?.append(launcher);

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
    const ready = () => {
      if (session.renderer.ready || performance.now() - start > 20000) void begin(saved.suite, saved, reason);
      else requestAnimationFrame(ready);
    };
    requestAnimationFrame(ready);
  } else if (flag) open(flag === '1' ? undefined : flag);
  return {open};
}

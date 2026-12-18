// Benchmark dialog: pick a suite, see the estimate, run with the GUI hidden,
// cancel at any time, then read a short summary and download the JSON
// report. Everything stays on this device: the report is a local download.

import { runBenchmark, estimateDurationMs } from '../bench/runner';
import { BrowserHost } from '../bench/browser-host';
import { SessionEngine } from '../bench/session-engine';
import { SUITES, findSuite, planRuns } from '../bench/scenarios';
import type { BenchmarkReport } from '../bench/schema';
import type { RendererSession } from '../session/renderer-session';
import { downloadBlob } from './capture';
import { element } from './fields';

declare global {
  interface Window {
    /** The last finished report, for tools that drive the page. */
    __galaxyBenchmark?: {report: BenchmarkReport | null; running: boolean};
  }
}

const minutes = (ms: number) => ms < 90000 ? `${Math.max(1, Math.round(ms / 1000))} s` : `${Math.round(ms / 60000)} min`;
const fixed = (x: number | null | undefined, digits = 1) => x === null || x === undefined ? '—' : x.toFixed(digits);

export function installBenchmark(session: RendererSession, canvas: HTMLCanvasElement, viewportRoot: HTMLElement,
                                 setAllGuiVisible: (visible: boolean) => void) {
  const engine = new SessionEngine(session, canvas);
  const state: {report: BenchmarkReport | null; running: boolean} = {report: null, running: false};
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
      const suite = findSuite(pick.value);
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
    const status = report.cancelled ? 'Cancelled' : report.completed ? 'Complete' : 'Incomplete';
    const dl = element('dl', 'kv-grid');
    const add = (k: string, v: string) => dl.append(element('dt', '', k), element('dd', '', v));
    add('Status', `${status} · ${report.summary.ok} of ${report.summary.runs} runs in ${minutes(report.durationMs)}`);
    add('Device', adapter || 'Unknown');
    add('Display', `${fixed(d.refreshHz, 0)} Hz · ${d.cssWidth}×${d.cssHeight} at ${d.devicePixelRatio}×`);
    for (const [group, fps] of Object.entries(report.summary.flightFpsByGroup)) add(`Flight fps, ${group}`, fixed(fps));
    const gate = report.summary.gate;
    const verdict = (pass: boolean | null) => pass === null ? 'not measured' : pass ? 'pass' : 'fail';
    add(`60 fps gate (${gate.optics}, ${gate.canvas})`, verdict(gate.pass));
    for (const [group, g] of Object.entries(gate.groups)) {
      add(`Gate, ${group}`, `${verdict(g.pass)} · p50 ${fixed(g.intervalP50Ms, 1)} ms · p95 ${fixed(g.intervalP95Ms, 1)} ms`);
    }
    add('Heaviest GPU stage', report.summary.heaviestPass ?? '—');
    const o = report.profilingOverhead;
    if (o) add('Profiling cost', `${fixed(o.delta.cpuP50Ms, 2)} ms CPU · ${fixed(o.delta.submitToDoneP50Ms, 2)} ms to completion`);
    if (report.interrupted) add('Note', 'The page was hidden during the run; timings are not representative.');
    if (report.errors.length) add('Errors', String(report.errors.length));
    const name = `rosse-benchmark-${report.suite}-${report.createdAt.slice(0, 19).replace(/[:T]/g, '-')}.json`;
    const download = button('Download JSON', () =>
      downloadBlob(JSON.stringify(report, null, 1), name, 'application/json'), 'benchmark-download');
    body.append(dl, download, button('Run again', () => setup(report.suite)));
  }

  async function begin(suiteId: string) {
    if (state.running) return;
    const suite = findSuite(suiteId);
    dialog.close();
    const wasHidden = viewportRoot.classList.contains('ui-cinema-hidden');
    setAllGuiVisible(false);
    cancelled = false;
    state.running = true;
    label.textContent = 'Starting…';
    bar.value = 0;
    veil.hidden = false;
    try {
      state.report = await runBenchmark(new BrowserHost(session.renderer, session.backend), engine, {
        suite,
        cancelled: () => cancelled,
        onProgress: p => {
          bar.value = p.fraction;
          label.textContent = `${Math.min(p.run + 1, p.runs)}/${p.runs} · ${p.stage} · ${minutes(p.remainingMs)} left`;
        },
      });
    } finally {
      state.running = false;
      veil.hidden = true;
      setAllGuiVisible(!wasHidden);
    }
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

  const flag = new URLSearchParams(location.search).get('benchmark');
  if (flag) open(flag === '1' ? undefined : flag);
  return {open};
}

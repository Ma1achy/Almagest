import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BENCH_SCHEMA_VERSION, validateReport, type BenchmarkReport } from '../../src/app/bench/schema';
import { findSuite, planRuns } from '../../src/app/bench/scenarios';
import { BenchmarkRunner, type BenchCheckpoint, type BenchEngine, type BenchHost } from '../../src/app/bench/runner';

const files: BenchmarkReport[] = [];
vi.mock('../../src/ui/download', () => ({downloadBlob: (data: string) => { files.push(JSON.parse(data)); }}));
/** What the page has: a graphics device or none, and a card that dies in one run. */
const card = {ok: true, dies: '', hangs: false, asked: [] as number[], comesBackAfter: Infinity, late: false};
let drawing = '';
vi.mock('../../src/app/bench/browser-host', () => ({BrowserHost: class { constructor() { return host; } }}));
vi.mock('../../src/app/bench/session-engine', () => ({SessionEngine: class { constructor() { return engine; } }}));

const name = {vendor: 'nvidia', architecture: 'turing', device: null, description: null, isFallbackAdapter: false};
const host = {
  now: () => performance.now(), nextFrame: () => new Promise<number>(r => { if (card.hangs) held.push(r); else requestAnimationFrame(r); }), hidden: () => false,
  device: () => ({backend: 'webgpu', adapter: card.ok ? {...name} : null, adapterFeatures: [], deviceFeatures: [], limits: {}, deviceLimits: {}, shaderF16: null,
    subgroups: null, timestampQuery: null, gpuTier: 0, reducedFeatures: false, devicePixelRatio: 2, cssWidth: 640, cssHeight: 400, refreshHz: null,
    userAgent: 'test', platform: 'test', hardwareConcurrency: 8, deviceMemoryGb: null, safeAreaPx: null}),
  build: () => ({app: 'almagest', version: '0', commit: null, dirty: null, mode: 'development', platform: 'web'}),
  view: () => ({width: 640, height: 400, dpr: 2}),
  memoryBudget: () => ({budgetBytes: null, source: 'test', mobile: false, jsHeapLimitBytes: null, frameGpuBudgetMs: null}),
} as BenchHost;
let scene = '', optics = '', area = 0, asked = true;
/** Everything the runner does to the page. */ const done: string[] = []; let held: ((t: number) => void)[] = [];
const engine = {
  backend: 'webgpu', timestampQuery: false, ok: () => card.ok,
  gpuStatus: () => ({ok: card.ok, recoveries: 0, reason: card.ok ? null : 'Graphics device lost', unavailable: !card.ok}),
  begin: () => 0, end: () => { done.push('end'); }, loadScene: s => { done.push('scene'); scene = s.id; asked = true; return null; }, setOptics: o => { optics = o.id; asked = true; }, setCanvas: (w, h) => { done.push('canvas'); area = w * h; asked = true; },
  actualSize: () => ({width: 640, height: 400}), path: () => [{pose: 0, phase: 'flight'}, {pose: 1, phase: 'hold'}], poseCounts: () => ({flight: 1, hold: 1, reverse: 0}),
  setPose: () => { done.push('pose'); asked = true; }, edit: () => { asked = true; }, setProfiling: () => {}, memory: () => null, resetPeak: () => {},
  frame: () => { drawing = `${scene}/${optics}/${area > 640 * 400 ? 'native' : 'dpr1'}`; if (drawing === card.dies && !card.late) card.ok = false; const rendered = asked && card.ok; if (rendered) asked = false;
    return {wanted: rendered, rendered, detectorOnly: false, cpuMs: 1, renderCpuMs: 1, activeSplats: null, refining: false, ...rendered && {done: Promise.resolve()}}; },
  askAgain: () => { card.asked.push(performance.now()); if (card.asked.length >= card.comesBackAfter) { card.ok = true; card.dies = ''; } return true; },
  quality: () => ({qualityTier: null, settings: {}}), boot: () => ({firstFrameMs: null, settledMs: null}),
} as BenchEngine<number>;

describe('a run that ends the page', () => {
  it('is on record at once, so that a second death does not bring it back', async () => {
    card.ok = true; card.dies = ''; card.hangs = false;
    const suite = {...findSuite('standard'), overhead: null, edits: false}, plan = planRuns(suite).map(r => r.id), at = plan.indexOf('disc/hst/dpr1');
    expect(at).toBe(16);
    vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => setTimeout(() => f(performance.now()), 0));
    const saved: BenchCheckpoint[] = [], started: string[] = [];
    const first = {schemaVersion: BENCH_SCHEMA_VERSION, suite: 'standard', createdAt: 'then', elapsedMs: 0, nextRun: at, runs: plan.slice(0, at).map(id => ({id, scene: id.split('/')[0], address: 'UnG 4P6B EHH4-D', group: 'galaxy', optics: 'survey', canvas: 'dpr1', status: 'ok', reason: null,
      requested: {width: 640, height: 400}, actual: null, load: null, edits: null, phases: {}, partsMs: null, stillLoading: [], peakTrackedBytes: null, limit: null, frames: null})), errors: [], deviceEvents: [], flightIntervals: [], refreshMs: 16, interrupted: false,
      inProgress: 'disc/hst/dpr1', editedScenes: [], baseBytes: 1, perPixelBytes: 1, reloads: 1} as unknown as BenchCheckpoint;
    // The page dies again in the very next run that draws: nothing is over, only what was kept until then counts.
    let end = false;
    await new BenchmarkRunner(host, engine, {suite, resume: first, cancelled: () => end, onCheckpoint: c => { if (!end) saved.push(structuredClone(c)); }, onRunStart: id => { started.push(id); end = true; }}).run();
    const kept = saved.at(-1)!;
    expect(kept.nextRun).toBeGreaterThan(at);
    expect(kept.runs[at]).toMatchObject({id: 'disc/hst/dpr1', status: 'failed', limit: {kind: 'deviceLost'}});
    expect(started).not.toContain('disc/hst/dpr1');
    const again: string[] = []; end = false;
    await new BenchmarkRunner(host, engine, {suite, resume: {...kept, inProgress: started[0]!}, cancelled: () => again.length > 2, onRunStart: id => again.push(id)}).run();
    expect(again).not.toContain('disc/hst/dpr1');
    expect(again).not.toContain(started[0]);
    vi.unstubAllGlobals();
  });
});

describe('the benchmark on a page', () => {
  let store: Map<string, string>, reload: ReturnType<typeof vi.fn>, ui: any, hears: Record<string, () => void>, page: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const wait = async (until: () => unknown, ms = 60000) => { for (let t = 0; t < ms && !until(); t += 50) await vi.advanceTimersByTimeAsync(50); expect(until()).toBeTruthy(); };
  const install = async (search = '') => {
    vi.resetModules(); (globalThis as any).location.search = search; ui = {running: null, fault: null, shown: '', touch() {}, wake() {}, reveal() { ui.shown ||= ui.running?.stage ?? 'nothing'; }, tell(t: string) { ui.told = t; }, console: { errors: [] as string[], error(t: string) { ui.console.errors.push(t); } }}; // eslint-disable-line @typescript-eslint/no-explicit-any
    const {installBenchmark} = await import('../../src/ui/benchmark');
    return installBenchmark({renderer: page, backend: 'webgpu'} as never, {} as never, ui, () => {});
  };
  beforeEach(() => {
    vi.useFakeTimers(); files.length = 0; done.length = 0; held = []; Object.assign(card, {ok: true, dies: '', hangs: false, asked: [], comesBackAfter: Infinity, late: false}); store = new Map(); reload = vi.fn(); hears = {};
    page = {get ready() { return card.ok; }, gpu: {get phase() { return card.ok ? 'ready' : 'starting'; }}};
    vi.stubGlobal('window', globalThis); vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => setTimeout(() => f(performance.now()), 16));
    vi.stubGlobal('sessionStorage', {getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k)});
    vi.stubGlobal('location', {search: '', reload}); vi.stubGlobal('document', {hidden: false, addEventListener() {}, removeEventListener() {}});
    vi.stubGlobal('navigator', {userAgent: 'Mozilla/5.0 Chrome/140.0 Safari/537.36'}); vi.stubGlobal('addEventListener', (k: string, f: () => void) => { hears[k] = f; });
    vi.spyOn(console, 'error').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

  it('lifts the dark screen of a page opened from a benchmark link once the first run moves', async () => {
    await install('?benchmark=standard');
    await wait(() => ui.running?.stage?.endsWith('loading')); expect(ui.shown).toBe('');
    await wait(() => ui.shown, 400000);
    expect(ui.running.text).toMatch(/^1 of /); expect(ui.running.stage).toMatch(/(flight|hold)$/);
  });

  it('fails a run once, reloads once, and ends with words and a file when there is still no card', async () => {
    card.dies = 'disc/hst/dpr1';
    (await install()).run('standard');
    await vi.advanceTimersByTimeAsync(200); console.error('D3D12 device removed');
    await wait(() => reload.mock.calls.length, 400000);
    const kept = JSON.parse(store.get('almagest.benchmark.checkpoint')!) as BenchCheckpoint;
    expect(kept.runs.filter(r => r.id === 'disc/hst/dpr1').map(r => r.status)).toEqual(['failed']);
    expect(files).toEqual([]);
    // The new page gets no card either.
    await install();
    expect(ui.running.text).toBe('Going on after a reload');
    // The page's own reload asks for this (app/boot.ts): the wait counts as running.
    expect((globalThis as any).__galaxyBenchmark.running).toBe(true); // eslint-disable-line @typescript-eslint/no-explicit-any
    await wait(() => ui.fault);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(ui.fault.text).toBe('Chrome is resting the graphics card. Reload with Chrome\'s own reload button, or wait two minutes. If it comes back, restart Chrome.');
    expect(ui.console.errors.at(-1)).toBe(ui.fault.text);
    expect(ui.running).toBeNull();
    expect(store.size).toBe(0);
    // The engine's own message does not take its place.
    ui.fault = {text: 'This browser has no WebGPU.'}; hears['almagest:engine']!();
    expect(ui.fault.label).toBe('Save report');
    ui.fault.retry();
    const file = files[0]!;
    expect(validateReport(file)).toEqual([]);
    expect(file.runs).toHaveLength(34);
    expect(file.runs[16]).toMatchObject({id: 'disc/hst/dpr1', status: 'failed'});
    expect(file.runs[16]!.reason).toMatch(/device lost/);
    expect(file.device.adapter?.architecture).toBe('turing');
    expect(file.consoleErrors!.join()).toContain('D3D12 device removed');
  });

  it('says that it broke off, offers what it measured, and can be started again', async () => {
    const bench = await install(); let wakes = 0; ui.wake = () => { if (!wakes++) throw new Error('no picture to wake'); };
    bench.run('standard'); await wait(() => ui.fault, 900000);
    expect(ui.fault.text).toBe('The benchmark broke off. Its report can be saved.'); expect(ui.running).toBeNull();
    expect((globalThis as any).__galaxyBenchmark.running).toBe(false); // eslint-disable-line @typescript-eslint/no-explicit-any
    const n = files.length; ui.fault.retry(); expect(files).toHaveLength(n + 1); expect(validateReport(files.at(-1)!)).toEqual([]);
    bench.run('standard'); await wait(() => ui.told?.startsWith('Done'), 900000);
  });

  it('asks again with growing waits, and goes on without a reload when the card comes back', async () => {
    card.dies = 'galaxy/survey/dpr1'; card.comesBackAfter = 3; (await install()).run('standard');
    await wait(() => card.asked.length === 3, 400000);
    const [a, b, c] = card.asked as [number, number, number]; expect(c - b).toBeGreaterThan(1.8 * (b - a));
    await wait(() => files.length, 900000);
    expect(reload).not.toHaveBeenCalled(); expect(files[0]!.completed).toBe(true);
    expect(files[0]!.runs.filter(r => r.reason?.startsWith('device lost')).map(r => r.id)).toEqual(['galaxy/survey/dpr1']);
  });

  it('names the run that killed the card, not the one that was next', async () => {
    // The loss shows only when the run is on record: it is found before the next one draws.
    card.dies = 'plants/survey/native'; card.late = true; const keep = (globalThis as any).sessionStorage.setItem; // eslint-disable-line @typescript-eslint/no-explicit-any
    (globalThis as any).sessionStorage.setItem = (k: string, v: string) => { keep(k, v); if (k.endsWith('checkpoint') && (JSON.parse(v) as BenchCheckpoint).runs.at(-1)?.id === card.dies) card.ok = false; }; // eslint-disable-line @typescript-eslint/no-explicit-any
    (await install()).run('standard'); await wait(() => reload.mock.calls.length, 900000);
    const kept = JSON.parse(store.get('almagest.benchmark.checkpoint')!) as BenchCheckpoint;
    expect(kept.nextRun).toBe(16);
    expect(kept.runs[15]).toMatchObject({id: 'plants/survey/native', status: 'failed'}); expect(kept.runs[15]!.reason).toMatch(/device lost/);
    expect(kept.deviceEvents.find(e => e.kind === 'lost')!.run).toBe('plants/survey/native');
  });

  it('stops while it waits for a card after a reload', async () => {
    card.dies = 'disc/hst/dpr1'; (await install()).run('standard'); await wait(() => reload.mock.calls.length, 400000);
    await install(); await vi.advanceTimersByTimeAsync(1000);
    ui.running.stop();
    expect(store.size).toBe(0);
    await wait(() => !ui.running);
    expect(files).toHaveLength(1); expect(files[0]!.cancelled).toBe(true); expect(files[0]!.runs[16]!.status).toBe('failed');
    expect(ui.fault).toBeNull(); expect(store.size).toBe(0); expect(reload).toHaveBeenCalledTimes(1);
  });

  it('stops when nothing answers any more, and still gives the file', async () => {
    (await install()).run('standard'); await vi.advanceTimersByTimeAsync(3000); expect(ui.running.text).toMatch(/of 34/);
    card.hangs = true; await vi.advanceTimersByTimeAsync(1000); ui.running.stop();
    expect(ui.running.text).toBe('Stopping');
    await wait(() => !ui.running, 7000);
    expect(files).toHaveLength(1); expect(validateReport(files[0])).toEqual([]); expect(files[0]!.runs).toHaveLength(34); expect(store.size).toBe(0);
    // The page is given back without waiting for an answer that may never come.
    expect(done.filter(x => x === 'end')).toHaveLength(1);
    // It comes after all, ten seconds late: nothing in the page changes any more.
    await vi.advanceTimersByTimeAsync(10000); const before = [...done], told = ui.told; card.hangs = false;
    for (const answer of held.splice(0)) answer(performance.now());
    await vi.advanceTimersByTimeAsync(30000);
    expect(done).toEqual(before); expect(ui.told).toBe(told); expect(ui.running).toBeNull(); expect(ui.fault).toBeNull(); expect(files).toHaveLength(1); expect(store.size).toBe(0);
  });
});

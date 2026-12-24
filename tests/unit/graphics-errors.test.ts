// What each kind of error costs (docs/graphics-errors.md). Every test here failed when any error threw the device away.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ENGINE_EVENT, GOOD_MS, GpuContext, MemoryPressure, type EngineNews, type Lease } from '../../src/photometric/gpu/context';
import { PassGraph, type TimedContext } from '../../src/photometric/gpu/pass-graph';
import { displayGraph } from '../../src/photometric/gpu/frame-graph';
import { splitEncoder } from '../../src/photometric/gpu/submit-budget';
import { RendererOwner } from '../../src/photometric/renderer-owner';
import { RenderResources as RealResources, type RenderResources } from '../../src/photometric/renderer';
import { defaultSessionState, RendererSession } from '../../src/session/renderer-session';
import { runFrameLoop } from '../../src/session/frame-loop';
import { safeArea } from '../../src/photometric/gpu/recovery';

type Scope = { filter: GPUErrorFilter; error: { message: string } | null };
/** A device that behaves as the standard says: a wrong command spoils its encoder, and the submission of it is an error. */
class Device {
  scopes: Scope[] = []; events: ((e: { error: { message: string }; preventDefault(): void }) => void)[] = [];
  submitted: string[][] = []; destroyed = 0; made = 0; bufferRoom = Infinity;
  limits = { maxTextureDimension2D: 16384, maxBufferSize: 256 << 20, maxStorageBufferBindingSize: 128 << 20 };
  lose!: (info: { reason: string; message: string }) => void;
  lost = new Promise(r => { this.lose = r; });
  queue = {
    submit: (list: { passes: string[]; bad: string | null }[]) => {
      const bad = list.find(c => c.bad);
      if (bad) this.error('validation', `[Invalid CommandBuffer] ${bad.bad}`); else this.submitted.push(...list.map(c => c.passes));
    },
    onSubmittedWorkDone: () => Promise.resolve(),
  };
  addEventListener(_: string, f: never) { this.events.push(f); }
  destroy() { this.destroyed++; this.lose({ reason: 'destroyed', message: '' }); }
  pushErrorScope(filter: GPUErrorFilter) { this.scopes.push({ filter, error: null }); }
  popErrorScope() { return Promise.resolve(this.scopes.pop()!.error); }
  error(filter: GPUErrorFilter, message: string) {
    const s = [...this.scopes].reverse().find(x => x.filter === filter);
    if (s) s.error ??= { message }; else for (const f of this.events) f({ error: filter === 'out-of-memory' ? new (globalThis as never as { GPUOutOfMemoryError: new (m: string) => Error }).GPUOutOfMemoryError(message) : { message }, preventDefault() {} });
  }
  createBuffer(d: { size: number }) { this.made++; if (d.size > this.bufferRoom) this.error('out-of-memory', 'no room'); return { size: d.size, destroy() {} }; }
  createTexture() { this.made++; return { destroy() {} }; }
  createCommandEncoder() {
    const c = { passes: [] as string[], bad: null as string | null };
    return { beginComputePass: (d?: { label?: string }) => { c.passes.push(d?.label ?? ''); return { wrong: () => { c.bad = 'a binding of another size'; }, end() {} }; }, finish: () => c };
  }
}
type Pass = { wrong(): void; end(): void };

function world() {
  const devices: Device[] = [];
  const requestAdapter = vi.fn(async (): Promise<unknown> => ({ limits: new Device().limits, features: new Set(), info: {}, requestDevice: async () => { const d = new Device(); devices.push(d); return d; } }));
  vi.stubGlobal('navigator', { gpu: { requestAdapter } });
  return { devices, requestAdapter };
}

/** A renderer with four passes on that device; `broken` and `throwing` name the bad ones. */
class Small {
  static createHierarchy() { return {}; }
  static broken = new Set<string>(); static throwing = new Set<string>(); static frames = 0; static made = 0; static forgot = 0; static shedding: string[] = []; static outside = ''; static waiting = false; static held = false;
  drawn = 0;
  constructor(_c: unknown, _h: unknown, private owner: GpuContext, _k: unknown, private lease: Lease) { Small.made++; }
  build() {} dispose() {} freshScene() {} forget() { Small.forgot++; } shed() { return Small.shedding.shift() ?? null; }
  graph = new PassGraph<TimedContext>('small', {}, ['cull', 'march', 'look', 'compose-display'].map(name => ({ name, reads: [], writes: [], encode: (enc: GPUCommandEncoder) => {
    if (Small.throwing.has(name)) (undefined as never as { sigma(): void }).sigma();
    const p = enc.beginComputePass() as never as Pass; if (Small.broken.has(name)) p.wrong(); p.end();
  } })), {});
  isGpuQueueSaturated() { return false; } prepareEdit(p: unknown) { return p; } prefetchScenario() {} getStructureAnchors() { return []; }
  render(...a: unknown[]) {
    const d = this.lease.device, { enc, send } = splitEncoder(d, () => {});
    if (Small.outside) throw Error(Small.outside);
    d.createBuffer({ size: 100, usage: 0 });
    this.graph.execute(enc, { tsOn: false, guard: this.owner.faults.guard((l, r) => this.lease.scope(l, r), send) });
    d.queue.submit([enc.finish()]);
    this.owner.submitted(d.queue.onSubmittedWorkDone() as Promise<undefined>, !Small.held);
    Small.frames++; void a;
    return { hierarchy: { spawnsThisFrame: 0 }, starfield: { baseStarCount: 0 }, dustAccumulating: Small.waiting, waiting: Small.waiting || Small.held, held: Small.held };
  }
}
type Raf = (t: number) => void;
function page(visible = { hidden: false }) {
  const rafs: Raf[] = [], on: Record<string, (() => void)[]> = {};
  const listen = (n: string, f: () => void) => { (on[n] ??= []).push(f); };
  vi.stubGlobal('devicePixelRatio', 2);
  vi.stubGlobal('requestAnimationFrame', (f: Raf) => rafs.push(f)); vi.stubGlobal('cancelAnimationFrame', () => { rafs.length = 0; });
  vi.stubGlobal('document', { getElementById: () => null, createElement: () => new Proxy({ style: {} } as Record<string, unknown>, { get: (o, k) => o[k as string] ?? (() => []) }), body: { appendChild() {} }, addEventListener: listen, get hidden() { return visible.hidden; } });
  vi.stubGlobal('window', { addEventListener: listen });
  vi.stubGlobal('ResizeObserver', class { observe() {} });
  return { rafs, fire: (n: string) => on[n]?.forEach(f => f()), async frame(n = 1) { for (let i = 0; i < n; i++) { for (const f of rafs.splice(0)) f(performance.now()); await vi.advanceTimersByTimeAsync(17); } } };
}
async function start() {
  const w = world(), p = page(), canvas = { clientWidth: 640, clientHeight: 480 } as HTMLCanvasElement;
  const owner = new RendererOwner(canvas, Small as never as typeof RenderResources);
  vi.spyOn(owner.gpu, 'notice').mockImplementation(() => {});
  await owner.init();
  const state = defaultSessionState(640, 480, 'spiral');
  const session = new (RendererSession as never as new (...a: unknown[]) => RendererSession)(owner, 'webgpu', state);
  runFrameLoop(session, canvas, now => { session.frame(now); });
  return { ...w, ...p, owner, session, gpu: owner.gpu, device: () => w.devices.at(-1)! };
}
const last = (d: Device) => d.submitted.flat().slice(-8);

beforeEach(() => {
  vi.useFakeTimers(); vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('GPUOutOfMemoryError', class extends Error {});
  const kept = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  Object.assign(Small, { broken: new Set(), throwing: new Set(), frames: 0, made: 0, forgot: 0, shedding: [], outside: '', waiting: false, held: false });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it('a pass the device refuses is found, left out, and tried again when a setting changes; the device stays', async () => {
  const { frame, gpu, session, device, devices, requestAdapter } = await start();
  await frame(3);
  expect(device().submitted.at(-1)).toEqual(['cull', 'march', 'look', 'compose-display']);  // one submission a frame in normal running
  Small.broken.add('march'); session.markDirty();
  await frame(8);
  expect(gpu.faults.passesOut).toEqual(['march']);
  expect(last(device())).not.toContain('march');
  expect(last(device())).toContain('compose-display');
  const said = vi.mocked(console.error).mock.calls.map(c => String(c[1]));
  expect(said.filter(s => /pass 'march'/.test(s) && /a binding of another size/.test(s))).toHaveLength(1);
  expect(Small.forgot).toBeGreaterThan(0);
  expect([devices.length, device().destroyed, Small.made, requestAdapter.mock.calls.length]).toEqual([1, 0, 1, 1]);
  expect(gpu.telemetry).toMatchObject({ gpuTier: 0, recoveryCount: 0 });
  Small.broken.clear(); session.setParams({ seed: 5 });
  await frame(3);
  expect(gpu.faults.passesOut).toEqual([]);
  expect(last(device())).toContain('march');
  for (let i = 0; i < 80; i++) { session.markDirty(); await frame(); }
  expect(device().submitted.at(-1)).toHaveLength(4);  // back to one submission
});

it('an error in our own frame costs that frame, the second one that pass', async () => {
  const { frame, gpu, session, device, devices } = await start();
  await frame(2);
  Small.throwing.add('look'); session.markDirty();
  await frame(6);
  expect(gpu.faults.passesOut).toEqual(['look']);
  expect(gpu.faults.dropped).toBe(2);
  expect(last(device())).toContain('compose-display');
  expect([devices.length, device().destroyed, Small.made]).toEqual([1, 0, 1]);
  expect(vi.mocked(console.error).mock.calls.filter(c => /pass 'look'.*sigma/s.test(String(c[1])))).toHaveLength(1);
});

it('a setting changed right after the failure brings the pass back, before any frame without it', async () => {
  const { frame, gpu, session, device } = await start();
  await frame(2);
  Small.throwing.add('look'); session.markDirty();
  for (let i = 0; i < 20 && !gpu.faults.passesOut.length; i++) await frame();
  expect(gpu.faults.passesOut).toEqual(['look']);
  Small.throwing.clear(); session.setObs({ exposureScale: 3 });
  await frame(3);
  expect(gpu.faults.passesOut).toEqual([]);
  expect(last(device())).toContain('look');
});

it('a view changed right after the drawing stopped is drawn', async () => {
  const { frame, gpu, session } = await start();
  await frame(2);
  Small.outside = 'no such galaxy'; session.markDirty();
  for (let i = 0; i < 20 && !gpu.faults.stopped; i++) await frame();
  expect(gpu.faults.stopped).not.toBe('');
  Small.outside = ''; session.setCamera({ azDeg: 40 });
  await frame(60);
  expect(gpu.faults.stopped).toBe('');
  expect(gpu.engine.state).toBe('running');
});

it('an error outside every pass stops the drawing for that view only, without spinning', async () => {
  const { frame, gpu, session, device } = await start();
  await frame(2);
  Small.outside = 'no such galaxy'; session.markDirty();
  await frame(60);
  expect(gpu.faults.dropped).toBe(2);
  expect(gpu.engine).toMatchObject({ state: 'stopped', text: expect.stringContaining('no such galaxy') });
  Small.outside = ''; await frame(40); const before = Small.frames;
  session.setCamera({ azDeg: 40 }); await frame(40);
  expect(Small.frames).toBeGreaterThan(before);
  expect(gpu.engine).toEqual({ state: 'running', text: '' });
  expect(device().destroyed).toBe(0);
});

it('twenty errors in a row change neither the device, the tier nor what is stored', async () => {
  const { frame, gpu, session, device, devices } = await start();
  await frame(2);
  for (let i = 0; i < 20; i++) { (i % 2 ? Small.throwing : Small.broken).add(['cull', 'march', 'look'][i % 3]!); session.setObs({ exposureScale: 1 + i / 100 }); device().error('validation', `stray ${i}`); await frame(3); }
  expect([devices.length, device().destroyed, Small.made]).toEqual([1, 0, 1]);
  expect(gpu.telemetry).toMatchObject({ gpuTier: 0, recoveryCount: 0 });
  expect(gpu.phase).toBe('ready'); expect(gpu.safeArea).toBeNull();
  Small.broken.clear(); Small.throwing.clear(); session.setObs({ exposureScale: 2 }); await frame(4);
  expect(last(device())).toEqual(expect.arrayContaining(['cull', 'march', 'look', 'compose-display']));
});

it('too little memory frees caches first, then makes less on the same device', async () => {
  const { frame, gpu, session, device, devices } = await start();
  await frame(2);
  Small.shedding = ['pages', 'ground']; device().bufferRoom = 50;
  for (let i = 0; i < 2; i++) { session.markDirty(); await frame(1); }
  expect(gpu.reliefs).toBeGreaterThanOrEqual(1); expect(gpu.rebuilds).toBe(0);
  await frame(1); expect(gpu.rebuilds).toBe(1); device().bufferRoom = Infinity; await vi.advanceTimersByTimeAsync(5000); await frame(5);
  expect(gpu.phase).toBe('ready');
  expect(gpu.telemetry.gpuTier).toBeLessThanOrEqual(1); expect(gpu.telemetry.recoveryCount).toBe(0);
  expect([devices.length, device().destroyed]).toEqual([1, 0]);
  expect(gpu.safeArea).toBeNull();
});

it('a true loss: new device, the last picture shown meanwhile, the scene untouched, a smaller area only for a while', async () => {
  const { frame, gpu, session, device, devices } = await start(), show = vi.spyOn(gpu.picture!, 'show');
  await frame(2);
  session.setCamera({ azDeg: 77 }); session.setParams({ seed: 9 });
  const before = structuredClone([session.camera, session.params, session.obs]);
  await frame(2);
  device().lose({ reason: 'unknown', message: 'GPU process ended' });
  await vi.advanceTimersByTimeAsync(1);
  expect(show).toHaveBeenCalled(); expect(gpu.engine.state).toBe('recovering');
  await vi.advanceTimersByTimeAsync(300); await frame(3);
  expect(devices).toHaveLength(2); expect(gpu.engine.state).toBe('running');
  expect([session.camera, session.params, session.obs]).toEqual(before);
  expect(gpu.telemetry.gpuTier).toBe(0); expect(gpu.safeArea).toBeGreaterThan(0);
  for (let i = 0; i < GOOD_MS / 500 + 5; i++) { session.markDirty(); await frame(); await vi.advanceTimersByTimeAsync(500); }
  expect(gpu.safeArea).toBeNull(); expect(JSON.parse(localStorage.getItem('almagest.gpu.heldArea')!)).toEqual({});
});

it('a loss right after our own error, or in a hidden tab, is not laid on the machine', async () => {
  const { frame, gpu, device } = await start(); await frame(2);
  device().error('validation', 'ours'); device().lose({ reason: 'unknown', message: '' });
  await vi.advanceTimersByTimeAsync(400); await frame(2);
  expect(gpu.safeArea).toBeNull(); expect(gpu.telemetry.gpuTier).toBe(0);
  await vi.advanceTimersByTimeAsync(20000); gpu.setPaused(true);
  device().lose({ reason: 'unknown', message: '' }); await vi.advanceTimersByTimeAsync(400); gpu.setPaused(false); await vi.advanceTimersByTimeAsync(400);
  expect(gpu.phase).toBe('ready'); expect(gpu.safeArea).toBeNull(); expect(safeArea('')).toBeNull();
});

it('a refused adapter: one reload, then a sentence and a button, never a loop', async () => {
  const { frame, gpu, device, requestAdapter } = await start(); await frame(2);
  let allowed = 1; const reload = vi.fn((asked?: boolean) => !!asked || allowed-- > 0); gpu.onAdapterGone = reload;
  requestAdapter.mockResolvedValue(null);
  device().lose({ reason: 'unknown', message: '' });
  await vi.advanceTimersByTimeAsync(60000);
  expect(reload.mock.results.filter(r => r.value)).toHaveLength(1); expect(gpu.phase).toBe('closed');
  // The page after the reload loses it again.
  const b = await start(); await b.frame(2); b.gpu.onAdapterGone = reload; b.requestAdapter.mockResolvedValue(null);
  b.device().lose({ reason: 'unknown', message: '' });
  await vi.advanceTimersByTimeAsync(60000);
  expect(reload.mock.results.filter(r => r.value)).toHaveLength(1);
  expect(b.gpu.engine).toMatchObject({ state: 'stopped', label: 'Reload' });
  const asked = b.requestAdapter.mock.calls.length; await vi.advanceTimersByTimeAsync(600000); expect(b.requestAdapter.mock.calls.length).toBe(asked);
  b.gpu.engine.act!(); expect(reload).toHaveBeenLastCalledWith(true);
});

it('asks again when told to, four times refused, without a reload of its own', async () => {
  const { frame, gpu, device, requestAdapter } = await start(); await frame(2);
  // While the benchmark runs the page answers no (app/boot.ts), whatever is refused.
  const hook = vi.fn((asked?: boolean) => !!asked), reload = vi.fn(); gpu.onAdapterGone = hook; vi.stubGlobal('location', { reload });
  requestAdapter.mockResolvedValue(null); device().lose({ reason: 'unknown', message: 'gone' });
  await vi.advanceTimersByTimeAsync(100); expect(gpu.askAgain()).toBe(false); // it still asks by itself: that is no new try
  await vi.advanceTimersByTimeAsync(10000); expect(gpu.phase).toBe('failed');
  for (const wait of [1000, 2000, 4000, 8000]) {
    const before = requestAdapter.mock.calls.length; await vi.advanceTimersByTimeAsync(wait); expect(requestAdapter.mock.calls.length).toBe(before);
    expect(gpu.askAgain()).toBe(true); await vi.advanceTimersByTimeAsync(5000);
    expect(requestAdapter.mock.calls.length).toBeGreaterThan(before); expect(gpu.phase).toBe('failed');
  }
  expect(reload).not.toHaveBeenCalled(); expect(hook.mock.results.every(r => r.value === false)).toBe(true);
  // The browser relents: the next try brings the picture back on this page.
  requestAdapter.mockResolvedValue({ limits: new Device().limits, features: new Set(), info: {}, requestDevice: async () => new Device() });
  expect(gpu.askAgain()).toBe(true); await vi.advanceTimersByTimeAsync(1000); expect(gpu.phase).toBe('ready'); expect(gpu.askAgain()).toBe(false);
  vi.stubGlobal('location', undefined);
});

it('slow building is not a lost connection', async () => {
  const { devices } = world(); page();
  const gpu = new GpuContext(() => new Promise(r => setTimeout(r, 40000)), () => {}, () => {}, () => {});
  const connecting = gpu.connect(); await vi.advanceTimersByTimeAsync(41000); await connecting;
  expect([devices.length, devices[0]!.destroyed, gpu.phase]).toEqual([1, 0, 'ready']);
});

it('a build that fails is tried again on the same device, and stops with a button that works', async () => {
  const { devices, requestAdapter } = world(); page(); let bad = true, builds = 0;
  const gpu = new GpuContext(() => { builds++; if (bad) throw Error('table missing'); }, () => {}, () => {}, () => {});
  await gpu.connect(); await vi.advanceTimersByTimeAsync(10000);
  expect([builds, gpu.phase, gpu.engine.state]).toEqual([4, 'failed', 'stopped']);
  bad = false; gpu.engine.act!(); await vi.advanceTimersByTimeAsync(1);
  expect([gpu.phase, devices.length, devices[0]!.destroyed, requestAdapter.mock.calls.length]).toEqual(['ready', 1, 0, 1]);
});

it('a storm of sizes, tabs and presets keeps one device and one set of resources', async () => {
  const { frame, fire, session, gpu, device, devices } = await start(); await frame(2);
  for (let i = 0; i < 60; i++) { Object.assign(session.camera, { width: 300 + 37 * i, height: 200 + 23 * i }); session.markDirty(); if (i % 3) await frame(); }
  for (const id of ['barred', 'edge_on', 'spiral', 'merger', 'barred', 'spiral']) session.applyPreset(id);
  for (let i = 0; i < 10; i++) { fire('pagehide'); await frame(2); fire('pageshow'); await frame(1); }
  const n = Small.frames; fire('pagehide'); session.markDirty(); await frame(20); expect(Small.frames).toBe(n);
  fire('pageshow'); await frame(2); expect(Small.frames).toBeGreaterThan(n);
  expect([devices.length, device().destroyed, Small.made, gpu.faults.refused]).toEqual([1, 0, 1, 0]);
});

it('sends its state as one event with a short sentence', async () => {
  const news: EngineNews[] = []; vi.stubGlobal('CustomEvent', class { constructor(readonly type: string, readonly init: { detail: EngineNews }) {} });
  vi.stubGlobal('dispatchEvent', (e: { type: string; init: { detail: EngineNews } }) => { if (e.type === ENGINE_EVENT) news.push(e.init.detail); });
  const { frame, gpu, device } = await start(); await frame(5);
  device().lose({ reason: 'unknown', message: '' }); await vi.advanceTimersByTimeAsync(300); await frame(3);
  gpu.fail(new MemoryPressure('no room')); await vi.advanceTimersByTimeAsync(300); await frame(3);
  gpu.close();
  expect(news.map(n => n.state)).toEqual(['running', 'recovering', 'running', 'recovering', 'running', 'stopped']);
  for (const n of news) expect(n.text.length).toBeLessThan(90);
});

it('a finished still scene costs a look a second, and wakes at once', async () => {
  const { frame, session, rafs } = await start(); await frame(3); let ticks = 0;
  const count = async (ms: number) => { ticks = 0; for (let t = 0; t < ms; t += 17) { ticks += rafs.length; await frame(); } return ticks; };
  await count(2000); expect(await count(10000)).toBeLessThan(15);
  const n = Small.frames; session.setCamera({ azDeg: 12 }); await frame(1); expect(Small.frames).toBe(n + 1);
  expect(await count(500)).toBeGreaterThan(20);
});

it('does not draw the same picture again and again while a scene is being built', async () => {
  const { frame, session } = await start(); await frame(2);
  Small.waiting = true; session.markDirty(); await frame(700); const n = Small.frames; await frame(100);  // exposure glides for 9 s
  expect(Small.frames).toBe(n);
  Small.waiting = false; session.markDirty(); await frame(1); expect(Small.frames).toBe(n + 1);
});

it('stays under the memory meant for the machine: one step a frame, on the same device, and gives up when nothing is left', async () => {
  const { frame, gpu, session, device, devices } = await start(); await frame(2);
  Small.shedding = ['pages', 'ground']; gpu.mostBytes = 10; gpu.memory!.liveBytes = 1e9;
  for (let i = 0; i < 6; i++) { session.markDirty(); await frame(); }
  expect(gpu.reliefs).toBe(2); expect(Small.shedding).toEqual([]);
  expect([devices.length, device().destroyed, Small.made, gpu.telemetry.gpuTier]).toEqual([1, 0, 1, 0]);
});

it('a frame that waits for its shaders is no picture, and is not drawn again until they call', async () => {
  const { frame, session, gpu } = await start(); await frame(2); const shown = gpu.frames;
  Small.held = true; session.setCamera({ azDeg: 5 }); await frame(1); const n = Small.frames; await frame(60);
  expect(Small.frames).toBe(n); expect(gpu.frames).toBe(shown);
  Small.held = false; gpu.onOpticsReady!(); await frame(1); expect([Small.frames, gpu.frames]).toEqual([n + 1, shown + 1]);
});

it('the telescope refused twice: the raster is never shown for a picture, the last one stays, and the page says why', async () => {
  // The real order and needs of the display's passes over a device that refuses the telescope's commands.
  const passes = displayGraph.passes, names = passes.map(p => p.name), real = Small.prototype.render;
  const graph = new PassGraph<TimedContext>('display', {}, passes.map(({ name, needs }) => ({ name, needs, reads: [], writes: [], encode: (enc: GPUCommandEncoder) => {
    const p = enc.beginComputePass() as never as Pass; if (Small.broken.has(name)) p.wrong(); p.end();
  } })), {});
  vi.spyOn(Small.prototype, 'render').mockImplementation(function (this: Small, ...a: unknown[]) { this.graph = graph; return real.apply(this, a); });
  const { frame, gpu, session, device, devices } = await start();
  await frame(3);
  expect(device().submitted.at(-1)).toEqual(names);
  Small.broken.add('telescope'); session.markDirty();
  await frame(4);
  const taken = () => device().submitted.flat().filter(p => p === 'compose-display').length, before = taken();
  for (let i = 0; i < 6; i++) { session.camera.paDeg += 1; session.markDirty(); await frame(); }
  // The careful frames that find the pass out may still draw: what the telescope left last. After them nothing is taken for a picture.
  expect(taken()).toBe(before);
  expect(gpu.faults.reasons).toEqual({ telescope: expect.stringContaining('a binding of another size') });
  expect(gpu.engine).toMatchObject({ state: 'stopped', text: expect.stringContaining('a binding of another size') });
  expect(gpu.faults.log.some(t => /pass 'telescope'.*a binding of another size/s.test(t))).toBe(true);
  expect(devices.length).toBe(1);
  Small.broken.clear(); session.setParams({ seed: 6 });
  await frame(40);
  expect(taken()).toBeGreaterThan(before); expect(gpu.faults.passesOut).toEqual([]); expect(gpu.engine.state).toBe('running');
});

it('what reads or adds to the telescope\'s image is left out with it, and an unsorted list is not drawn', () => {
  const run = (out: string[]) => { const done: string[] = []; new PassGraph<TimedContext>('display', {}, displayGraph.passes.map(({ name, needs }) => ({ name, needs, reads: [], writes: [], encode: () => { done.push(name); } })), {})
    .execute({} as GPUCommandEncoder, { tsOn: false, guard: { skips: p => out.includes(p), run: (_, f) => f() } }); return displayGraph.passes.map(p => p.name).filter(n => !done.includes(n)); };
  expect(run([])).toEqual([]);
  expect(run(['telescope'])).toEqual(['telescope', 'auto-exposure', 'telescope-wings', 'look', 'compose-display']);
  expect(run(['sort-tiles'])).toEqual(['sort-tiles', 'raster-tiles']);
  expect(run(['dust-volume'])).toEqual(['dust-volume']);
});

it('the raster has a buffer of its own in every form, never the one the display reads', () => {
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 128, COPY_SRC: 4 });
  const made: { size: number }[] = [], result = { size: 0 }, self = { telescope: { width: 3024, height: 1720, packed: true, result }, fgEmissionBuf: null as { size: number } | null, separateEmission: null,
    device: { createBuffer: (d: { size: number }) => { const b = { size: d.size, destroy() {} }; made.push(b); return b; } }, invalidateBindGroups() {} };
  const ensure = (RealResources.prototype as never as { ensureEmission(packed: boolean): void }).ensureEmission;
  const pixels = 3024 * 1720;
  ensure.call(self, true); expect(self.fgEmissionBuf).toBe(made[0]); expect(made[0]!.size).toBe(8 * pixels);
  ensure.call(self, true); expect(made).toHaveLength(1);
  ensure.call(self, false); expect(self.fgEmissionBuf!.size).toBe(16 * pixels); expect(self.fgEmissionBuf).not.toBe(result);
});

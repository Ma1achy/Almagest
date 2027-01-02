import { simulateFrames } from '../frames';
import { recovery } from '../../../../../../src/app/storage/recovery';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GpuContext } from '../../../../../../src/engine/render/gpu/context.gpu';
import { Faults } from '../../../../../../src/engine/render/gpu/recovery/faults';
import { lastWords, noteRefused } from '../../../../../../src/engine/render/gpu/recovery/last-words';

class OutOfMemory extends Error {}

type Scope = { filter: GPUErrorFilter; error: { message: string } | null };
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
    if (s) s.error ??= { message }; else for (const f of this.events) f({ error: filter === 'out-of-memory' ? new OutOfMemory(message) : { message }, preventDefault() {} });
  }
  createBuffer(d: { size: number }) { this.made++; if (d.size > this.bufferRoom) this.error('out-of-memory', 'no room'); return { size: d.size, destroy() {} }; }
  createTexture() { this.made++; return { destroy() {} }; }
  createCommandEncoder() {
    const c = { passes: [] as string[], bad: null as string | null };
    return {
      beginComputePass: (d?: {
        label?: string }) => {
        const at = c.passes.push(d?.label ?? '') - 1;
        return { wrong: () => { c.bad = 'a binding of another size'; }, rename: (l: string) => { c.passes[at] = l; }, end() {} };
      },
      finish: () => c };
  }
}

function world() {
  const devices: Device[] = [];
  const requestAdapter = vi.fn(async (): Promise<unknown> => ({
    limits: new Device().limits,
    features: new Set(),
    info: {},
    requestDevice: async () => { const d = new Device(); devices.push(d); return d; } }));
  vi.stubGlobal('navigator', { gpu: { requestAdapter } });
  return { devices, requestAdapter };
}

type Raf = (t: number) => void;
function page(visible = { hidden: false }) {
  const rafs: Raf[] = [], on: Record<string, (() => void)[]> = {};
  const listen = (n: string, f: () => void) => { (on[n] ??= []).push(f); };
  vi.stubGlobal('devicePixelRatio', 2);
  simulateFrames();
  vi.stubGlobal(
    'document',
    {
      getElementById: () => null,
      createElement: () => new Proxy({ style: {} } as Record<string, unknown>, { get: (o, k) => o[k as string] ?? (() => []) }),
      body: { appendChild() {} },
      addEventListener: listen,
      get hidden() { return visible.hidden; } }
  );
  vi.stubGlobal('window', { addEventListener: listen });
  vi.stubGlobal('ResizeObserver', class { observe() {} });
  return { rafs, fire: (n: string) => on[n]?.forEach(f => f()) };
}

beforeEach(() => {
  vi.useFakeTimers(); vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('GPUOutOfMemoryError', OutOfMemory);
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it('slow building is not a lost connection', async () => {
  const { devices } = world(); page();
  const gpu = new GpuContext(() => new Promise(r => setTimeout(r, 40000)), () => {}, () => {}, () => {}, recovery(globalThis.localStorage));
  const connecting = gpu.connect(); await vi.advanceTimersByTimeAsync(41000); await connecting;
  expect([devices.length, devices[0]!.destroyed, gpu.phase]).toEqual([1, 0, 'ready']);
});

it('a build that fails is tried again on the same device, and stops with a button that works', async () => {
  const { devices, requestAdapter } = world(); page(); let bad = true, builds = 0;
  const gpu = new GpuContext(() => { builds++; if (bad) throw Error('table missing'); }, () => {}, () => {}, () => {}, recovery(globalThis.localStorage));
  await gpu.connect(); await vi.advanceTimersByTimeAsync(10000);
  expect([builds, gpu.phase, gpu.engine.state]).toEqual([4, 'failed', 'stopped']);
  bad = false; gpu.engine.act!(); await vi.advanceTimersByTimeAsync(1);
  expect([gpu.phase, devices.length, devices[0]!.destroyed, requestAdapter.mock.calls.length]).toEqual(['ready', 1, 0, 1]);
});

it('keeps what the compiler said last, short, and says it again where the device only says that something is invalid', () => {
  const shader = Array.from({ length: 900 }, (_, i) => `let line${i} = ${i};`).join('\n'), safari = `${shader}\n12:9: error: cannot construct a value of type Quad`;
  expect(lastWords(safari).length).toBeLessThan(600); expect(lastWords(safari)).toContain('cannot construct a value of type Quad');
  expect(lastWords(`error: no matching constructor\n${shader}`)).toContain('no matching constructor'); expect(lastWords('short')).toBe('short');
  const told: string[] = [], f = new Faults(t => told.push(t)); noteRefused(`Pipeline telescope columns failed: ${lastWords(safari)}`);
  f.refuse('pass \'telescope\'', 'ComputePipeline is invalid to use');
  expect(told[0]).toContain('invalid to use'); expect(told[0]).toContain('cannot construct a value of type Quad'); expect(told[0]!.length).toBeLessThan(900);
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FrameNumbers, KEPT, type Watched } from '../../../src/app/measure/frame-numbers';
import type { RendererSession } from '../../../src/session/renderer-session';

// The real session is what it watches: this line is checked by the compiler.
const _fits = (s: RendererSession): Watched => s; void _fits;
let calls: ((t: number) => void)[], now: number, wanted: boolean, profiling: boolean, session: Watched & { lastTelemetry: { cpuMs: number } | null };
const step = async (ms: number, draws = true) => { now += ms; if (draws) session.lastTelemetry = { cpuMs: 3 }; const f = calls; calls = []; for (const g of f) g(now); await Promise.resolve(); await Promise.resolve(); };
beforeEach(() => {
  calls = []; now = 1000; wanted = true; profiling = false;
  vi.stubGlobal('document', { hidden: false }); vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => calls.push(f)); vi.stubGlobal('cancelAnimationFrame', () => { calls = []; });
  session = { lastTelemetry: null, wantsFrame: () => wanted, renderer: { setProfiling: (_, on) => { profiling = on; }, device: { features: { has: () => true }, queue: { onSubmittedWorkDone: async () => {} } }, gpu: { memory: { snapshot: () => ({ liveBytes: 3 << 20, peakBytes: 5 << 20 }) } } } };
});
afterEach(() => vi.unstubAllGlobals());

describe('the numbers of the overlay', () => {
  it('ask for nothing while closed', async () => {
    const n = new FrameNumbers(session); expect(calls).toHaveLength(0); expect(profiling).toBe(false);
    n.open(); n.open(); expect(calls).toHaveLength(1); expect(profiling).toBe(true);
    n.close(); expect(calls).toHaveLength(0); expect(profiling).toBe(false); await step(16); expect(n.count).toBe(0);
  });
  it('tell even pictures from uneven ones with the same rate', async () => {
    const even = new FrameNumbers(session); even.open(); for (let i = 0; i < 101; i++) await step(16); const a = even.read(); even.close();
    const uneven = new FrameNumbers(session); uneven.open(); for (let i = 0; i < 101; i++) await step(i % 2 ? 12 : 20); const b = uneven.read();
    expect(a).toMatchObject({ pictures: 100, jitter: 0, spikes: 0, processor: 3, memoryMB: 3, peakMB: 5, hasClock: true, chip: null, stages: null }); expect(a.rate).toBeCloseTo(62.5); expect(a.screen).toBeCloseTo(62.5);
    expect(b.rate).toBeCloseTo(62.5, 0); expect(b.jitter).toBeCloseTo(8);
  });
  it('count a long wait as a spike, and rest as nothing', async () => {
    const n = new FrameNumbers(session); n.open(); for (let i = 0; i < 40; i++) await step(16);
    await step(100); expect(n.read()).toMatchObject({ spikes: 1, longest: 100, worst1: 100 });
    wanted = false; for (let i = 0; i < 50; i++) await step(16, false); wanted = true; await step(16); await step(16);
    expect(n.read()).toMatchObject({ spikes: 1, longest: 100, pictures: 41 });
  });
  it('see pictures slower than the screen, and keep to their room', async () => {
    const n = new FrameNumbers(session); n.open(); for (let i = 0; i < 3 * KEPT; i++) { await step(16, false); await step(16, false); await step(16); }
    const r = n.read(); expect(r.pictures).toBe(KEPT); expect(r.gap).toBe(48); expect(r.screen).toBeCloseTo(62.5);
  });
});

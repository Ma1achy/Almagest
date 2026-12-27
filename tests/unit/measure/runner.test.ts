import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Picture } from '../../../src/app/measure/picture-data';
import { Runner, clock } from '../../../src/app/measure/runner';
import type { Drawn, Subject } from '../../../src/app/measure/measured.gpu';

/** A subject whose frames take the time they are told, one after another on one queue. */
class Made {
  name = 'made'; at: number[] = []; free = 0; busy = 0; now = 0; shown = 0; clockSeen: number[] = [];
  constructor(readonly ms: (i: number) => number, readonly idleFrom = Infinity) {}
  device = { queue: { onSubmittedWorkDone: () => new Promise<void>(r => setTimeout(r, Math.max(0, this.free - Date.now()))) } } as unknown as GPUDevice; canvas = {} as HTMLCanvasElement;
  pose(_: string, i: number) { this.now = i; }
  draw(): Drawn { this.clockSeen.push(performance.now()); if (this.busy-- > 0) return 'busy'; if (this.now >= this.idleFrom) return 'nothing to draw'; this.at.push(this.now); this.free = Math.max(Date.now(), this.free) + this.ms(this.now); return 'drawn'; }
  async picture(): Promise<Picture> { return this.make(this.now, 30); } async reference(): Promise<Picture> { return this.make(this.now, 0); }
  private make(i: number, off: number): Picture { return { width: 64, height: 48, data: Uint8ClampedArray.from({ length: 4 * 64 * 48 }, (_, k) => k % 4 === 3 ? 255 : 100 + 50 * Math.sin((k >> 2) % 64 / 5 + i) + off) }; }
}
const runner = (m: Made) => new Runner(m as unknown as Subject);
beforeEach(() => { vi.stubGlobal('document', { hidden: false, addEventListener() {} }); });
afterEach(() => { vi.unstubAllGlobals(); clock.go(); });

describe('a timed block', () => {
  it('draws every frame by its index, in order, however slow; the lead is not counted', async () => {
    const m = new Made(i => i === 5 ? 60 : 8), r = await runner(m).block({ move: 'fast', drive: 'free', frames: 10 }); expect(m.at).toEqual(Array.from({ length: 22 }, (_, i) => i - 12)); expect(r.drawn).toBe(10); expect(r.cost).toHaveLength(10);
    expect(r.cost[5]!).toBeGreaterThan(45); expect(r.cost[3]!).toBeLessThan(45); for (const [i, l] of r.latency.entries()) expect(l!, `frame ${i}`).toBeGreaterThan(5);
  });
  it('shows the wait that two frames in flight hide', async () => { const at = async (inFlight: number) => { const r = await runner(new Made(() => 20)).block({ move: 'fast', drive: 'free', frames: 12, inFlight }); return r.latency.map(x => x!).sort((a, b) => a - b)[6]!; }; expect(await at(2)).toBeGreaterThan(1.4 * await at(1)); });
  it('tries a refused frame again, and knows a picture at rest from a missing one', async () => {
    const m = new Made(() => 3); m.busy = 5; expect((await runner(m).block({ move: 'rest', drive: 'free', frames: 4 })).drawn).toBe(4);
    const r = await runner(new Made(() => 3, 2)).block({ move: 'rest', drive: 'free', frames: 6 }); expect(r.drawn).toBe(2); expect(r.latency.map(x => x === null)).toEqual([false, false, true, true, true, true]);
  });
  it('ends the job at a frame over the limit, also one that never comes back', async () => {
    const m = new Made(i => i === 2 ? 150 : 5); await expect(runner(m).block({ move: 'rest', drive: 'free', frames: 30, stopMs: 80 })).rejects.toThrow('limit 80'); expect(m.at.length).toBeLessThan(6);
    await expect(runner(new Made(() => 1e6)).block({ move: 'rest', drive: 'free', frames: 3, stopMs: 60 })).rejects.toThrow('not back');
  });
});
describe('a replay', () => {
  it('stops the clock but for one step a frame, and lets it go again, also after a fault', async () => {
    const m = new Made(() => 7); await runner(m).records({ move: 'rest', frames: 5 }); const d = m.clockSeen.slice(1).map((t, i) => t - m.clockSeen[i]!); for (const x of d) expect(x).toBeCloseTo(1000 / 60, 6);
    const now = performance.now(); await new Promise(r => setTimeout(r, 5)); expect(performance.now()).toBeGreaterThan(now); await expect(runner(new Made(() => { throw Error('fault'); })).records({ move: 'rest' })).rejects.toThrow('fault'); expect(clock.at).toBeNull();
  });
  it('sets each kept frame against its own settled one and its neighbours', async () => {
    const names: string[] = [], q = await runner(new Made(() => 0)).pictures('fast', { frames: 12, keep: [4, 8], save: async n => { names.push(n); return `${n}.png`; } });
    expect(names).toEqual(['fast-004-shown', 'fast-004-reference', 'fast-004-difference', 'fast-008-shown', 'fast-008-reference', 'fast-008-difference']); expect(q.frames.map(f => [f.index, f.error.worst, f.flicker!.rms < 1.5])).toEqual([[4, 30, true], [8, 30, true]]); expect(q.moving!.over2).toBe(1); expect(q.still).toBeNull(); expect(Math.abs(q.moving!.ghost!)).toBeLessThan(.1);
  });
});

// Drives one subject in the page: probes, timed blocks, replays with pictures, profiles. It gives raw numbers back; what they mean
// is worked out by the pure modules beside it.
import type { Probe } from './contention';
import { difference, differencePicture, flicker, ghosting, type Picture } from './picture';
import { MOVES, type Move } from './scenes';
import type { Quality, QualityLine } from './schema';
import type { Drawn, Subject } from './subject';
import { Tap, type FrameRecord, type TapOptions } from './tap';
import { frameGpuMs } from './timeline';

const real = performance.now.bind(performance), later = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
/** For replays: the page's clock stands still but for one step a frame, so nothing in the engine that asks the time sees how slow the machine is. */
export const clock = {
  at: null as number | null,
  stop(ms: number) { this.at = ms; performance.now = () => this.at ?? real(); }, step(ms: number) { if (this.at !== null) this.at += ms; }, go() { this.at = null; delete (performance as { now?: unknown }).now; },
};
export const pageStepMs = () => { let least = Infinity, last = real(); for (let k = 0; k < 40; k++) { let t = real(); while (t === last) t = real(); least = Math.min(least, t - last); last = t; } return least; };

export class Stopped extends Error {}
export interface BlockOptions { move: Move; drive: 'free' | 'display'; frames?: number; /** A frame that takes longer ends the job. */ stopMs?: number; inFlight?: number }
/** Everything by frame index; null where that frame was not drawn. */
export interface Raw { cost: (number | null)[]; latency: (number | null)[]; cpu: (number | null)[]; /** Union of the passes' stamps, where a tap listens with stamps. */ gpu: (number | null)[]; drawn: number; hidden: boolean; seconds: number }

export type Driven = Pick<Subject, 'device' | 'pose' | 'draw'>;
export class Runner<S extends Driven = Subject> {
  tap: Tap | null = null; /** Timed blocks go without the tap. */ quiet = false; /** What the tap heard in the last block. */ heard: FrameRecord[] = []; private hidden = false; private units = 1 << 12; private probePipe: GPUComputePipeline | null = null; private readonly began = real();
  constructor(readonly subject: S, private readonly signal?: AbortSignal) { document.addEventListener('visibilitychange', () => { if (document.hidden) this.hidden = true; }, { signal }); }
  private get queue() { return this.subject.device.queue; }

  // ---- is the chip shared

  /** Times of a small fixed piece of work, ms per 2^16 turns, alone on the queue. */
  async probe(n = 9): Promise<Probe & { units: number }> {
    await this.queue.onSubmittedWorkDone(); const d = this.subject.device;
    this.probePipe ??= d.createComputePipeline({ label: 'measure: probe', layout: 'auto', compute: { module: d.createShaderModule({ label: 'measure: probe', code: `@group(0) @binding(0) var<storage, read_write> o: array<f32, 64>;
      @compute @workgroup_size(64) fn main(@builtin(local_invocation_index) i: u32, @builtin(workgroup_id) g: vec3u) { var x = f32(i + g.x); for (var k = 0u; k < 1024u; k++) { x = fract(x * 1.61803 + f32(k)) * 3.7; } o[i] = x; }` }), entryPoint: 'main' } });
    const out = d.createBuffer({ label: 'measure: probe', size: 256, usage: GPUBufferUsage.STORAGE }), bind = d.createBindGroup({ layout: this.probePipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: out } }] });
    const once = async (groups: number) => { const e = d.createCommandEncoder({ label: 'measure: probe' }), p = e.beginComputePass({ label: 'measure: probe' }); p.setPipeline(this.probePipe!); p.setBindGroup(0, bind); p.dispatchWorkgroups(Math.min(65535, groups)); p.end(); const t = real(); this.queue.submit([e.finish()]); await this.queue.onSubmittedWorkDone(); return real() - t; };
    // The size is found once a page: long enough for the clock, far below any limit.
    if (!this.sized) { let g = 16; while (g < 32768 && await once(g) < 2) g *= 2; this.units = g; this.sized = true; }
    for (let k = 0; k < 3; k++) await once(this.units); // wakes the chip
    const ms: number[] = [], at = real() - this.began; for (let k = 0; k < n; k++) ms.push(await once(this.units) * 1024 / this.units); out.destroy(); return { at, ms, units: this.units };
  }
  private sized = false;

  // ---- timed frames

  /** Frames of a move, in order, none left out. */
  async block(o: BlockOptions): Promise<Raw> {
    const { subject: s } = this, m = MOVES[o.move], n = o.frames ?? m.frames, stop = o.stopMs ?? Infinity, most = o.inFlight ?? 2;
    const cost: (number | null)[] = Array(n).fill(null), latency = [...cost], cpu = [...cost], gpu = [...cost]; let last: number | null = null, drawn = 0, late = '', due = Infinity; const flying: { done: Promise<void>; sent: number }[] = [], start = real(); this.hidden = document.hidden;
    // The watch also ends a frame that never comes back.
    const watch = stop === Infinity ? undefined : setInterval(() => { if (real() > due) late ||= `a frame was not back after ${Math.round(real() - due + stop)} ms, limit ${stop}`; }, 20), wait = async () => { const f = flying[0]!; if (stop === Infinity) return f.done; while (!late && await Promise.race([f.done.then(() => false), later(25).then(() => true)])); if (late) throw new Stopped(late); };
    const tap = this.quiet ? null : this.tap; await this.tap?.finish(); const raf = () => new Promise<number>(r => requestAnimationFrame(r));
    try {
      let shown: number | null = null;
      for (let i = -m.lead; i < n; i++) {
        if (o.drive === 'display') await raf(); while (flying.length >= most) await wait();
        if (this.signal?.aborted) break;
        const set = real(); s.pose(o.move, i, n); let how: Drawn = 'busy', used = 0;
        tap?.begin(i); for (const until = set + 10000; ;) { this.signal?.throwIfAborted(); const t = real(); how = s.draw(); used += real() - t; if (how !== 'busy') break; if (real() > until) throw Error(`frame ${i} was refused for 10 s`); if (flying.length) await wait(); else await later(1); if (o.drive === 'display') await raf(); }
        tap?.end(); if (how === 'nothing to draw') { last = null; shown = null; if (o.drive === 'free') await later(0); continue; }
        const sent = real(); if (!flying.length) due = sent + stop;
        const f = { sent, done: this.queue.onSubmittedWorkDone().then(() => {
          const t = real(); flying.splice(flying.indexOf(f), 1); due = flying.length ? t + stop : Infinity; if (t - Math.max(sent, last ?? 0) > stop) late ||= `frame ${i} took ${Math.round(t - Math.max(sent, last ?? 0))} ms, limit ${stop}`;
          if (i >= 0) { latency[i] = t - set; if (o.drive === 'free' && last !== null) cost[i] = t - last; } last = t;
        }) }; flying.push(f);
        if (o.drive === 'display') { if (i >= 0 && shown !== null) cost[i] = sent - used - shown; shown = sent - used; }
        if (i >= 0) { cpu[i] = used; drawn++; }
      }
      while (flying.length) await wait();
    } finally { clearInterval(watch); }
    this.heard = (await tap?.finish() ?? []).filter(f => f.index >= 0 && f.passes.some(p => p.inFrame)); for (const f of this.heard) gpu[f.index] = frameGpuMs(f);
    return { cost, latency, cpu, gpu, drawn, hidden: this.hidden || document.hidden, seconds: (real() - start) / 1000 };
  }

  // ---- replays: the same frames once more, one at a time, under a stopped clock

  async records(o: { move: Move; frames?: number; stepMs?: (i: number) => number; tap?: TapOptions; each?: (i: number, how: Drawn) => void | Promise<void> }): Promise<{ frames: FrameRecord[]; cpu: number[] }> {
    const { subject: s } = this, m = MOVES[o.move], n = o.frames ?? m.frames, held = this.tap, tap = held ?? (o.tap ? new Tap(s.device, { now: real }) : null), cpu: number[] = [], was = tap?.options;
    clock.stop(real()); if (tap) { tap.options = { ...o.tap }; await tap.finish(); }
    try {
      for (let i = -m.lead; i < n; i++) {
        clock.step(o.stepMs?.(i) ?? 1000 / 60); s.pose(o.move, i, n); tap?.begin(i); const t = real(); let how = s.draw(); for (let k = 0; how === 'busy' && k < 2000; k++) { await this.queue.onSubmittedWorkDone(); await later(2); how = s.draw(); } if (i >= 0 && how === 'drawn') cpu.push(real() - t); tap?.end();
        await o.each?.(i, how); await this.queue.onSubmittedWorkDone(); await later(0);
      }
      const all = tap ? await tap.finish() : []; return { frames: all.filter(f => f.index >= 0 && f.passes.some(p => p.inFrame)), cpu };
    } finally { clock.go(); if (tap && !held) tap.remove(); else if (tap && was) tap.options = was; }
  }

  /** Pictures at the kept frames of a move, each against the settled one of its pose, and against its neighbours. */
  async pictures(this: Runner<Subject>, move: Move, o: { frames?: number; keep?: number[]; pixelsPerDegree?: number; save: (name: string, p: Picture) => Promise<string> }): Promise<Quality> {
    const { subject: s } = this, n = o.frames ?? MOVES[move].frames, keep = (o.keep ?? MOVES[move].keep).filter(k => k > 0 && k < n - 1), want = new Set(keep.flatMap(k => [k - 1, k])), shown = new Map<number, Picture>(); let last: Picture | null = null;
    await this.records({ move, frames: n, each: async (i, how) => { if (!want.has(i) && !(want.has(i + 1))) return; const p = how === 'drawn' || !last ? await s.picture() : last; last = p; if (want.has(i)) shown.set(i, p); } });
    const refs = new Map<number, Picture>(), ref = async (i: number) => { let r = refs.get(i); if (!r) { s.pose(move, i, n); r = await s.reference(); refs.set(i, r); } return r; };
    // Edits happen at frames: go through them in order, so a reference has the settings of its frame.
    clock.stop(real()); try { for (let i = -1; i < n; i++) { if (move === 'edit') s.pose(move, i, n); if (keep.some(k => Math.abs(k - i) <= 1)) await ref(i); } } finally { clock.go(); }
    const frames: Quality['frames'] = [];
    for (const k of keep) {
      const a = shown.get(k)!, r = refs.get(k)!, moving = MOVES[move].moving, name = `${move}-${String(k).padStart(3, '0')}`;
      frames.push({ index: k, moving, error: difference(r, a, o.pixelsPerDegree), ghost: ghosting(refs.get(k - 1)!, r, refs.get(k + 1)!, a), flicker: flicker(shown.get(k - 1)!, refs.get(k - 1)!, a, r),
        files: { shown: await o.save(`${name}-shown`, a), reference: await o.save(`${name}-reference`, r), difference: await o.save(`${name}-difference`, differencePicture(r, a)) } });
    }
    return { frames, moving: worst(frames.filter(f => f.moving)), still: worst(frames.filter(f => !f.moving)) };
  }
}

/** The worst of each over the kept frames. */
export function worst(frames: Quality['frames']): QualityLine | null {
  if (!frames.length) return null; const most = (f: (x: Quality['frames'][number]) => number | null | undefined) => { const v = frames.map(f).filter((x): x is number => typeof x === 'number'); return v.length ? Math.max(...v) : null; };
  const soft = frames.map(f => f.error.detail[0]).filter((x): x is number => x !== null);
  return { over2: most(f => f.error.over2)!, seen: most(f => f.error.eye.seen)!, strong: most(f => f.error.eye.strong)!, detail: soft.length ? Math.min(...soft) : null, ghost: most(f => f.ghost?.share), flicker: most(f => f.flicker?.rms) };
}

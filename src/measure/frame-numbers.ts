// The numbers of the frame overlay: one source, read by whoever draws it. Closed it costs nothing: no display callback and no stamps
// on the chip. Open it has a callback of its own and writes into fixed arrays.
//
//   const numbers = frameNumbers(session);
//   numbers.open(); ... numbers.read() a few times a second for the words, gaps / work / spike / head / count for the graph ... numbers.close();
import { passBuckets, quantileSorted, type PassBucket } from '../bench/stats';
import type { GpuPassTimingsMs } from '../photometric/renderer';

/** What is read of a session: small, so that a test can stand in for it. */
export interface Watched {
  wantsFrame(now: number): boolean;
  readonly lastTelemetry: { cpuMs: number } | null;
  readonly renderer: {
    setProfiling(reason: string, on: boolean): void; readonly submittedTimings?: Promise<GpuPassTimingsMs | undefined>;
    readonly device?: { features: { has(name: string): boolean }; queue: { onSubmittedWorkDone(): Promise<unknown> } } | undefined;
    readonly gpu: { memory?: { snapshot(): { liveBytes: number; peakBytes: number } } | null };
  };
}
export interface FrameReading {
  /** Pictures counted. Times at rest, when nothing is to be drawn, are left out. */ pictures: number;
  /** Pictures a second, by the median. */ rate: number | null;
  /** ms between pictures: median, mean of the slowest hundredth (at least one), longest. */ gap: number | null; worst1: number | null; longest: number | null;
  /** Mean change from one gap to the next, ms: 0 is perfectly even. */ jitter: number | null;
  /** Gaps over twice the median and at least 8 ms more. */ spikes: number;
  /** ms from handing a picture over to its end on the chip. The screen's own beat is not in it. */ work: number | null;
  /** ms of the page's own processor time for a picture. */ processor: number | null;
  /** ms on the chip by its own clock, and by stage; null where the browser has no such clock. */ chip: number | null; stages: Record<PassBucket, number> | null; hasClock: boolean;
  /** Pictures a second the screen shows at most, from the quickest callbacks. */ screen: number | null;
  /** Megabytes the engine keeps on the graphics card, now and at most. */ memoryMB: number | null; peakMB: number | null;
}
export const KEPT = 240;

export class FrameNumbers {
  /** ms between pictures and ms of work, as rings: the newest is at `head - 1`, `count` are filled. Not to be written from outside. */
  readonly gaps = new Float32Array(KEPT); readonly work = new Float32Array(KEPT); readonly spike = new Uint8Array(KEPT);
  head = 0; count = 0; isOpen = false;
  private readonly beats = new Float32Array(KEPT); private beat = 0;
  private readonly cpu = new Float32Array(KEPT); private readonly chip = new Float32Array(KEPT); private chipHead = 0; private chipCount = 0;
  private readonly sorted = new Float32Array(KEPT); private stages: Record<PassBucket, number> | null = null;
  private raf = 0; private last = 0; private shown = 0; private seen: unknown = null; private timed: unknown = null; private run = 0; private median = 0;

  constructor(private readonly session: Watched) {}

  open() {
    if (this.isOpen) return;
    this.isOpen = true; this.clear();
    this.session.renderer.setProfiling('numbers', true);
    this.raf = requestAnimationFrame(this.tick);
  }
  close() {
    if (!this.isOpen) return;
    this.isOpen = false; this.run++;
    cancelAnimationFrame(this.raf);
    this.session.renderer.setProfiling('numbers', false);
    this.seen = this.timed = null;
  }
  /** Starts counting anew, after a change of scene for instance. */
  clear() { this.run++; this.head = this.count = this.beat = this.chipHead = this.chipCount = 0; this.last = this.shown = this.median = 0; this.stages = null; this.seen = this.session.lastTelemetry; }

  private readonly tick = (now: number) => {
    if (!this.isOpen) return;
    this.raf = requestAnimationFrame(this.tick);
    if (document.hidden) { this.last = this.shown = 0; return; }
    if (this.last) this.beats[this.beat++ % KEPT] = now - this.last;
    this.last = now;
    const tel = this.session.lastTelemetry;
    // Nothing to draw: the wait until the next picture is rest, not slowness.
    if (tel === this.seen) { if (!this.session.wantsFrame(now)) this.shown = 0; return; }
    this.seen = tel;
    const at = this.head, run = this.run, before = this.shown; this.shown = now;
    if (!before || !tel) return;
    const gap = now - before, { renderer } = this.session;
    this.gaps[at] = gap; this.work[at] = NaN; this.cpu[at] = tel.cpuMs; this.spike[at] = this.median && gap > 2 * this.median && gap > this.median + 8 ? 1 : 0;
    this.head = (at + 1) % KEPT; this.count = Math.min(KEPT, this.count + 1);
    // The usual gap changes slowly: it is enough to look at it now and then.
    if (this.count === 9 || this.count > 9 && this.head % 16 === 0) this.median = this.middle(this.gaps, this.count) ?? 0;
    const sent = performance.now();
    renderer.device?.queue.onSubmittedWorkDone().then(() => { if (run === this.run) this.work[at] = performance.now() - sent; }, () => {});
    const timings = renderer.submittedTimings;
    if (timings && timings !== this.timed) {
      this.timed = timings;
      timings.then(g => { if (!g || run !== this.run) return; this.chip[this.chipHead] = g.gpuSpanMs; this.chipHead = (this.chipHead + 1) % KEPT; this.chipCount = Math.min(KEPT, this.chipCount + 1); this.stages = passBuckets(g); }, () => {});
    }
  };

  private sort(from: Float32Array, count: number) { let n = 0; for (let i = 0; i < count; i++) if (Number.isFinite(from[i]!)) this.sorted[n++] = from[i]!; return this.sorted.subarray(0, n).sort(); }
  private middle(from: Float32Array, count: number, q = .5) { const s = this.sort(from, count); return s.length ? quantileSorted(s, q) : null; }

  /** For the words of the overlay. Sorts a few hundred numbers: a few times a second is enough. */
  read(): FrameReading {
    const n = this.count, s = this.sort(this.gaps, n), gap = n ? quantileSorted(s, .5) : null, slow = Math.max(1, Math.floor(n / 100)), longest = n ? s[n - 1]! : null, first = (this.head - n + KEPT) % KEPT;
    let worst = 0, spikes = 0, change = 0;
    for (let i = 0; i < slow && i < n; i++) worst += s[n - 1 - i]! / slow;
    for (let i = 0; i < n; i++) { const k = (first + i) % KEPT; spikes += this.spike[k]!; if (i) change += Math.abs(this.gaps[k]! - this.gaps[(k + KEPT - 1) % KEPT]!); }
    const { renderer } = this.session, beat = this.middle(this.beats, Math.min(KEPT, this.beat), .1), memory = renderer.gpu.memory?.snapshot(), mb = (b?: number) => b === undefined ? null : Math.round(b / 1048576);
    return {
      pictures: n, rate: gap ? 1000 / gap : null, gap, worst1: n ? worst : null, longest, jitter: n > 1 ? change / (n - 1) : null, spikes,
      work: this.middle(this.work, n), processor: this.middle(this.cpu, n), chip: this.middle(this.chip, this.chipCount), stages: this.stages,
      hasClock: renderer.device?.features.has('timestamp-query') ?? false, screen: this.beat > 20 && beat ? 1000 / beat : null, memoryMB: mb(memory?.liveBytes), peakMB: mb(memory?.peakBytes),
    };
  }
}
export const frameNumbers = (session: Watched) => new FrameNumbers(session);

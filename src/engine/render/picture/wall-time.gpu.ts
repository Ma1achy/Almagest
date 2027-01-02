import { profileMs } from '../../../core/tape/profile';
import { attemptAsync } from '../../../core/result';

// source: OURS, the least that a batch counts for, for the browser tells the end of a work only now and then
const LEAST_MS = 4;
// source: OURS, two ends told within this time were told together, and what lies between them is not known
const TOGETHER_MS = .5;
// source: OURS, a word of the device that comes within this time after our own frame has waited for its end
const AFTER_MS = 2;
const MOST_FLYING = 12, FRAMES_KEPT = 16;

export interface Mark { readonly atMs: number; readonly done: Promise<number | undefined> }

// source: OURS, where the device has no clocks, a work is timed by the wall between two marks. MEASURED on a loaded M3 (1 January 2027), an end is told up to half a second late, and a work that seems to begin at the late end of the one before it would seem short: it is never told shorter than its even part of all that was under way since it was sent
export class WallTime {
  private flying = 0;
  private readonly frames: (readonly [number, number])[] = [];
  constructor(private readonly queue: Pick<GPUQueue, 'onSubmittedWorkDone'>) {}

  get free(): number { return MOST_FLYING - this.flying; }

  mark(): Mark {
    return { atMs: profileMs(), done: attemptAsync(() => this.queue.onSubmittedWorkDone(), () => ({ kind: 'lost' } as const)).then(({ ok }) => ok ? profileMs() : undefined) };
  }

  worked(fromMs: number, toMs: number): void {
    this.frames.push([fromMs, toMs]);
    if (this.frames.length > FRAMES_KEPT) this.frames.shift();
  }

  async between(from: Mark, to: Mark): Promise<number | undefined> {
    const underWay = ++this.flying + 1;
    const [began, ended] = await Promise.all([from.done, to.done]);
    this.flying--;
    if (began === undefined || ended === undefined) return undefined;
    const held = this.frames.find(([start, end]) => began >= start && began <= end + AFTER_MS);
    const earliest = ended - began < TOGETHER_MS ? to.atMs : Math.max(to.atMs, held ? Math.min(began, held[0]) : began);
    return Math.max(LEAST_MS, ended - earliest, (ended - to.atMs) / underWay);
  }
}

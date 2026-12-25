// GPU time per command buffer. iOS ends a page whose submission holds the
// GPU for about a second or more, so no submit may carry unbounded work. The
// dust march is the one pass whose count per frame varies (a converged
// capture runs all of its frames at once), so it is cut into submits of at
// most SUBMIT_BUDGET_MS, and into row bands when one march alone is longer.
// The same budget holds on every device: a fast GPU fits everything in one
// submit and its command stream does not change.

const USUAL_MS = (() => {
  const query = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('submitBudgetMs');
  return Number(query) > 0 ? Number(query) : 120;
})();
/** On a machine that lost its device while it drew. */
const CAREFUL_MS = 40;
/** Target GPU milliseconds per submit. `?submitBudgetMs=` overrides it (tests force bands with it). */
export let SUBMIT_BUDGET_MS = USUAL_MS;
/** Smaller submits after a loss, for as long as the smaller picture it taught (recovery.ts). */
export function carefulSubmits(on: boolean): void { SUBMIT_BUDGET_MS = on ? Math.min(CAREFUL_MS, USUAL_MS) : USUAL_MS; }
/**
 * GPU milliseconds per half-resolution march pixel before a device has been
 * measured: an iPhone march took 243 ms at 603 × 990 (benchmark 2026-12-19).
 * A faster device measures itself down within a few frames.
 */
export const MARCH_MS_PER_PIXEL = 243 / (603 * 990);

/** Marches per submit, and row bands per march when one march exceeds the budget. */
export function marchPlan(marchMs: number, budgetMs = SUBMIT_BUDGET_MS): {perSubmit: number; bands: number} {
  if (!(marchMs > 0)) return {perSubmit: Infinity, bands: 1};
  return {
    perSubmit: Math.max(1, Math.floor(budgetMs / marchMs)),
    bands: Math.max(1, Math.ceil(marchMs / budgetMs)),
  };
}

/** One march's units of work for a frame: [frame index, band] pairs grouped into submits. */
export function marchGroups(first: number, frames: number, plan: {perSubmit: number; bands: number}): [number, number][][] {
  const groups: [number, number][][] = [];
  if (plan.bands > 1) {
    for (let j = first; j < first + frames; j++) for (let b = 0; b < plan.bands; b++) groups.push([[j, b]]);
    return groups;
  }
  for (let j = first; j < first + frames; j += plan.perSubmit) {
    const group: [number, number][] = [];
    for (let k = j; k < Math.min(first + frames, j + plan.perSubmit); k++) group.push([k, 0]);
    groups.push(group);
  }
  return groups;
}

/** Rows per band, even so each band starts on a march workgroup row (16 × 2). */
export function bandRows(height: number, bands: number): number {
  return 2 * Math.ceil(Math.ceil(height / Math.max(1, bands)) / 2);
}

export type SubmitKind = 'deposit' | 'march' | 'frame' | 'page' | 'fill' | 'rest';
/** Kinds that go to the queue before the end of the frame. */
export type CutKind = Exclude<SubmitKind, 'frame'>;
/** Which row band of one march a submit carries (absent: whole marches). */
export interface BandPart {first: boolean; last: boolean}

/** Frames in a row under half the budget before their passes share a submit again. */
const CALM = 8;
/** Exact march samples the estimate keeps; it is their maximum. */
const MARCH_SAMPLES = 4;

interface PassSet { readonly passes: ReadonlySet<string>; calm: number }
/** What a submit belonged to when it was sent: a frame's end comes when later ones are on their way. */
interface Expected { set: PassSet | null; sets: ReadonlyMap<string, PassSet>; split: boolean }

/**
 * Submitted GPU work and its measured cost. Completion callbacks run in queue
 * order, so a submit's GPU time is at most the time from its own submission
 * to its completion; from the previous completion, if later, it is measured.
 * Neither is exact: a page sees completions late, and often several in one
 * task, so one interval can take another's time or lose its own.
 */
export class GpuClock {
  /** Measured GPU ms per march pixel; starts at the prior. */
  msPerPixel = MARCH_MS_PER_PIXEL;
  /**
   * A submit that carried a march with other work ran over the budget: the
   * next march goes in a submit of its own, to be measured (DustVolume.encode).
   */
  probe = false;
  private exact: number[] = [];
  /** Estimated GPU ms of submitted work that has not completed. */
  inFlightMs = 0;
  private readonly ms: Partial<Record<SubmitKind, number>> = {};
  private lastDone = 0;
  /** A banded march so far: when its first band started and the pixels done. */
  private span: {start: number; pixels: number} | null = null;

  constructor(private readonly now: () => number = () => performance.now()) {}

  /** Estimated GPU ms of one full march at this many half-resolution pixels. */
  marchMs(pixels: number): number {
    return this.msPerPixel * pixels;
  }

  /** What a ray of a closure page costs, in rays of the march: it splits at the joins and is not sorted by work. Assumed until a submit was too long. */
  pageRays = 2;
  /** Estimated GPU ms of so many rays of a closure page. */
  pageMs(rays: number): number { return this.pageRays * this.marchMs(rays); }
  /** GPU ms of a dust brick's fill; assumed until a submit was too long. */
  brickMs = .5;
  /**
   * A cost seen in one submit. Only one over the budget raises it, and at most fourfold at once: a time holds the wait for its own delivery too, and
   * learning from short ones would cut ever finer (as `track` says of bands). It falls again while full submits take under half of what was expected.
   */
  private learn(cost: number, least: number, ms: number, estimateMs: number): number {
    if (!(estimateMs > 0)) return cost;
    if (ms > SUBMIT_BUDGET_MS && ms > estimateMs) return cost * Math.min(4, ms / estimateMs);
    return estimateMs > .5 * SUBMIT_BUDGET_MS && ms < .5 * estimateMs ? Math.max(least, .8 * cost) : cost;
  }

  /**
   * The passes of a frame around the march (tiles, raster, sky, telescope, film) go one to a submit: from the start, when nobody knows what
   * they take, and again once a frame's own submit was over the budget. They share one after `CALM` frames in half of it. That holds for
   * these passes in this view: with another scene, size or set of passes nobody knows again (`expects`).
   */
  splitRest = true;
  private restMs = 0;
  /** Sets of passes seen in this view, and their calm frames in a row. A view has its own map: what comes late from an earlier one counts there. */
  private sets = new Map<string, PassSet>();
  private view = '';
  /** The set of the frame being recorded; null: it is another kind of frame, whose time says nothing of these. */
  private set: PassSet | null = { passes: new Set(), calm: 0 };
  /** What the next frame draws. `counts` false: its passes are not timed one by one, so nothing is learned from it. */
  expects(view: string, passes: readonly string[], counts = true): void {
    if (view !== this.view) { this.view = view; this.sets = new Map(); }
    const key = passes.join();
    let set = this.sets.get(key);
    if (!set) this.sets.set(key, set = { passes: new Set(passes), calm: 0 });
    // Fewer passes than were calm together are calm too.
    this.splitRest = ![...this.sets.values()].some(s => s.calm >= CALM && passes.every(p => s.passes.has(p)));
    this.set = counts ? set : null;
  }
  /** The next frame is one that is never cut: kept light, dark matter alone, a readback. */
  apart(): void { this.set = null; }
  private frameDone(ms: number, { set, sets, split }: Expected): void {
    const all = this.restMs + ms; this.restMs = 0;
    if (!set) return;
    if (!split) { if (ms > SUBMIT_BUDGET_MS) { for (const s of sets.values()) s.calm = 0; set.calm = 0; if (sets === this.sets) this.splitRest = true; } return; }
    set.calm = all < .5 * SUBMIT_BUDGET_MS ? set.calm + 1 : 0;
    if (set === this.set && set.calm >= CALM) this.splitRest = false;
  }

  /** Last measured GPU ms of a submit of this kind (0 before a measurement). */
  estimate(kind: SubmitKind): number {
    return this.ms[kind] ?? 0;
  }

  /**
   * Track one submit. `marchPixels` counts the march pixels it carries; a
   * march-only submit measures the march, a mixed one only bounds it.
   *
   * The bands of one march (`band`) measure it whole, from the first band's
   * start to the last band's completion. Each completion also carries the
   * latency of its delivery to the page, and when several arrive in one task
   * the first takes all their time: per band, that cost would be spread over
   * fewer pixels the more bands there are, so the estimate would ask for more
   * bands still (measured: 2 bands to 95 on one desktop march of 220 ms).
   *
   * `sound` says later whether the device took the submit's frame: a refused one comes back at once, and would look cheap.
   */
  track(done: Promise<unknown>, kind: SubmitKind, estimateMs: number, marchPixels = 0, band?: BandPart, sound?: () => Promise<boolean>): void {
    const submitted = this.now();
    const estimate = Math.max(0, estimateMs);
    this.inFlightMs += estimate;
    const expected = { set: this.set, sets: this.sets, split: this.splitRest };
    void done.then(() => {
      const t = this.now();
      const start = Math.max(submitted, this.lastDone);
      this.lastDone = t;
      this.inFlightMs = Math.max(0, this.inFlightMs - estimate);
      if (!sound) return this.account(kind, submitted, start, t, estimate, marchPixels, band, expected);
      return sound().then(ok => {
        if (ok) return this.account(kind, submitted, start, t, estimate, marchPixels, band, expected);
        this.span = null; if (expected.split && expected.set) expected.set.calm = 0;
        if (kind === 'frame') this.restMs = 0;
      });
    }, () => { this.inFlightMs = Math.max(0, this.inFlightMs - estimate); });
  }

  /** What a submit that the device took says about costs. */
  private account(kind: SubmitKind, submitted: number, start: number, t: number, estimate: number, marchPixels: number, band: BandPart | undefined, expected: Expected): void {
    if (kind === 'page') this.pageRays = this.learn(this.pageRays, 1, t - start, estimate);
    else if (kind === 'fill') this.brickMs = this.learn(this.brickMs, .01, t - start, estimate);
    else if (kind === 'rest') this.restMs += t - start;
    else if (kind === 'frame') this.frameDone(t - start, expected);
    // A mixed submit bounds a whole march by its whole time since
    // submission. One band's rows may cost less than the march's mean.
    if (kind !== 'march') return this.sample(kind, t - start, band ? 0 : marchPixels, t - submitted);
    if (!band) return this.sample(kind, t - start, marchPixels);
    if (band.first) this.span = {start, pixels: 0};
    const span = this.span;
    if (span) span.pixels += marchPixels;
    if (!band.last || !span) return this.sample(kind, t - start);
    this.span = null;
    this.sample(kind, t - start, span.pixels, t - span.start);
  }

  /** A timestamp-query measurement of one whole march. */
  marchTimed(ms: number, pixels: number): void {
    if (ms > 0 && pixels > 0) this.march(ms / pixels, true);
  }

  /**
   * `marchMs` (default `ms`) is the time of the `marchPixels`: a banded march
   * spans several submits, and a mixed submit bounds it from its submission.
   */
  sample(kind: SubmitKind, ms: number, marchPixels = 0, marchMs = ms): void {
    // Completions delivered in one task carry no duration.
    if (ms >= .5) {
      const prev = this.ms[kind];
      this.ms[kind] = prev === undefined || ms > prev ? ms : prev + .5 * (ms - prev);
    }
    if (!(marchPixels > 0 && marchMs >= .5)) return;
    this.march(marchMs / marchPixels, kind === 'march');
    if (kind !== 'march' && marchMs > SUBMIT_BUDGET_MS) this.probe = true;
  }

  /**
   * The estimate is the largest of the last few exact samples, so it rises
   * at once (the next submit must not run long) and one interval that lost
   * time to a late delivery cannot drop it. An upper bound (the whole time
   * of a submit that also carried other passes) lowers it to the bound.
   */
  private march(perPixel: number, exact: boolean): void {
    if (exact) {
      this.exact.push(perPixel);
      if (this.exact.length > MARCH_SAMPLES) this.exact.shift();
      this.msPerPixel = Math.max(...this.exact);
      this.probe = false;
      return;
    }
    if (perPixel >= this.msPerPixel) return;
    this.msPerPixel = perPixel;
    this.exact = this.exact.map(p => Math.min(p, perPixel));
  }
}

/** Submit the commands encoded so far: what they hold, for the clock. */
export type SubmitCut = (kind: CutKind, estimateMs: number, marchPixels: number, band?: BandPart) => void;

/**
 * A command encoder whose commands so far can be submitted mid-frame. The
 * returned encoder stays valid: after `cut` it records into a fresh one, so
 * code holding it (the pass graphs, the frame's final submit) is unchanged.
 */
export function splitEncoder(
  device: GPUDevice,
  submit: (commands: GPUCommandBuffer, kind: CutKind, estimateMs: number, marchPixels: number, band?: BandPart) => void,
): {enc: GPUCommandEncoder; cut: SubmitCut; send: () => void} {
  let inner = device.createCommandEncoder();
  // What is set on the encoder (pass-graph.ts names the passes so) stays on it after a cut. Its methods look for the encoder when they are called.
  const own = new Map<PropertyKey, unknown>();
  const enc = new Proxy({} as GPUCommandEncoder, {
    get: (_, key) => {
      if (own.has(key)) return own.get(key);
      const value: unknown = Reflect.get(inner, key, inner);
      return typeof value === 'function' ? (...args: unknown[]) => (Reflect.get(inner, key, inner) as (...args: unknown[]) => unknown).apply(inner, args) : value;
    },
    set: (_, key, value) => { own.set(key, value); return true; },
  });
  const take = () => {
    const commands = inner.finish();
    inner = device.createCommandEncoder();
    return commands;
  };
  // `send`: off with it, unmeasured (a pass sent alone to see whether the device takes it).
  return {enc, cut: (kind, estimateMs, marchPixels, band) => submit(take(), kind, estimateMs, marchPixels, band), send: () => device.queue.submit([take()])};
}

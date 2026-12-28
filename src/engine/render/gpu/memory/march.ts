import type { Milliseconds } from '../../../../core/units';
import { heard, noteFault } from '../../../../core/workers/spawn';
import { profileMs } from '../../../../core/tape/profile';


const USUAL_MS = (() => {
  const query = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('submitBudgetMs');
  return Number(query) > 0 ? Number(query) : 120;
})();
const CAREFUL_MS = 40;
let budgetMs = USUAL_MS;
export const submitBudgetMs = () => budgetMs;
export function carefulSubmits(on: boolean): void { budgetMs = on ? Math.min(CAREFUL_MS, USUAL_MS) : USUAL_MS; }
// source: benchmark 2026-12-19 (iPhone march 243 ms at 603 x 990)
export const MARCH_MS_PER_PIXEL = 243 / (603 * 990);

export function marchPlan(marchMs: number, budgetMs = submitBudgetMs()): {perSubmit: number; bands: number} {
  if (!(marchMs > 0)) return {perSubmit: Infinity, bands: 1};
  return {
    perSubmit: Math.max(1, Math.floor(budgetMs / marchMs)),
    bands: Math.max(1, Math.ceil(marchMs / budgetMs)),
  };
}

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

export function bandRows(height: number, bands: number): number {
  return 2 * Math.ceil(Math.ceil(height / Math.max(1, bands)) / 2);
}

export type SubmitKind = 'deposit' | 'march' | 'frame' | 'page' | 'fill' | 'rest';
export type CutKind = Exclude<SubmitKind, 'frame'>;
export interface BandPart {first: boolean; last: boolean}

const CALM = 8;
const MARCH_SAMPLES = 4;

interface PassSet { readonly passes: ReadonlySet<string>; calm: number }
interface Expected { set: PassSet | null; sets: ReadonlyMap<string, PassSet>; split: boolean }

export class GpuClock {
  msPerPixel = MARCH_MS_PER_PIXEL;
  probe = false;
  private exact: number[] = [];
  inFlightMs = 0;
  private readonly ms: Partial<Record<SubmitKind, number>> = {};
  private lastDone = 0;
  private span: {start: number; pixels: number} | null = null;

  constructor(private readonly now: () => number = profileMs) {}

  marchMs(pixels: number): number {
    return this.msPerPixel * pixels;
  }

  pageRays = 2;
  pageMs(rays: number): number { return this.pageRays * this.marchMs(rays); }
  brickMs = .5;
  private learn(cost: number, least: number, ms: number, estimateMs: number): number {
    if (!(estimateMs > 0)) return cost;
    if (ms > submitBudgetMs() && ms > estimateMs) return cost * Math.min(4, ms / estimateMs);
    return estimateMs > .5 * submitBudgetMs() && ms < .5 * estimateMs ? Math.max(least, .8 * cost) : cost;
  }

  splitRest = true;
  private restMs = 0;
  private sets = new Map<string, PassSet>();
  private view = '';
  private set: PassSet | null = { passes: new Set(), calm: 0 };
  expects(view: string, passes: readonly string[], counts = true): void {
    if (view !== this.view) { this.view = view; this.sets = new Map(); }
    const key = passes.join();
    let set = this.sets.get(key);
    if (!set) this.sets.set(key, set = { passes: new Set(passes), calm: 0 });
    this.splitRest = ![...this.sets.values()].some(s => s.calm >= CALM && passes.every(p => s.passes.has(p)));
    this.set = counts ? set : null;
  }
  apart(): void { this.set = null; }
  private frameDone(ms: number, { set, sets, split }: Expected): void {
    const all = this.restMs + ms; this.restMs = 0;
    if (!set) return;
    if (!split) { if (ms > submitBudgetMs()) { for (const s of sets.values()) s.calm = 0; set.calm = 0; if (sets === this.sets) this.splitRest = true; } return; }
    set.calm = all < .5 * submitBudgetMs() ? set.calm + 1 : 0;
    if (set === this.set && set.calm >= CALM) this.splitRest = false;
  }

  estimate(kind: SubmitKind): Milliseconds {
    return this.ms[kind] ?? 0;
  }

  track(done: Promise<unknown>, kind: SubmitKind, estimateMs: number, marchPixels = 0, band?: BandPart, sound?: () => Promise<boolean>): void {
    const submitted = this.now();
    const estimate = Math.max(0, estimateMs);
    this.inFlightMs += estimate;
    const expected = { set: this.set, sets: this.sets, split: this.splitRest };
    heard(done.then(() => {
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
    }, error => {
      this.inFlightMs = Math.max(0, this.inFlightMs - estimate);
      this.span = null;
      noteFault('Graphics work did not finish', String(error));
    }), 'Could not check whether the graphics device accepted the frame');
  }

  private account(kind: SubmitKind, submitted: number, start: number, t: number, estimate: number, marchPixels: number, band: BandPart | undefined, expected: Expected): void {
    if (kind === 'page') this.pageRays = this.learn(this.pageRays, 1, t - start, estimate);
    else if (kind === 'fill') this.brickMs = this.learn(this.brickMs, .01, t - start, estimate);
    else if (kind === 'rest') this.restMs += t - start;
    else if (kind === 'frame') this.frameDone(t - start, expected);
    if (kind !== 'march') return this.sample(kind, t - start, band ? 0 : marchPixels, t - submitted);
    if (!band) return this.sample(kind, t - start, marchPixels);
    if (band.first) this.span = {start, pixels: 0};
    const span = this.span;
    if (span) span.pixels += marchPixels;
    if (!band.last || !span) return this.sample(kind, t - start);
    this.span = null;
    this.sample(kind, t - start, span.pixels, t - span.start);
  }

  marchTimed(ms: number, pixels: number): void {
    if (ms > 0 && pixels > 0) this.march(ms / pixels, true);
  }

  sample(kind: SubmitKind, ms: number, marchPixels = 0, marchMs = ms): void {
    if (ms >= .5) {
      const prev = this.ms[kind];
      this.ms[kind] = prev === undefined || ms > prev ? ms : prev + .5 * (ms - prev);
    }
    if (!(marchPixels > 0 && marchMs >= .5)) return;
    this.march(marchMs / marchPixels, kind === 'march');
    if (kind !== 'march' && marchMs > submitBudgetMs()) this.probe = true;
  }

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

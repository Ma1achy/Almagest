import type { Pixels, Seconds, UnitInterval } from '../../../core/units';

// source: OURS, seconds in which a finer level that comes late passes in over the one that stood for it
export const ARRIVES_S = 0.4;
// source: OURS, a slow frame counts for no more than this share of an arrival
const LONGEST_STEP: UnitInterval = 0.25;
// source: OURS, less than this is the rounding of the steps' sum, far under one step of the finest clock
const ROUNDING = 1e-6;

// source: OURS, where pictures stand longer than a passing takes no step of it is seen, so what comes may take its place whole
export const passesUnseen = (stoodS: number, overS: number) => stoodS >= overS;
// source: OURS, pictures stand long where two in a row did; after a single wait the next ones may come quickly and show each step
export class PicturesStood {
  private lastS?: number;
  private beforeS = 0;
  next(nowS: number) {
    const stoodS = this.lastS === undefined ? 0 : nowS - this.lastS, least = Math.min(stoodS, this.beforeS);
    this.lastS = nowS;
    this.beforeS = stoodS;
    return least;
  }
  forget() { this.lastS = undefined; this.beforeS = 0; }
}

// source: OURS, the clock that whatever passes reads its share by. A share that is not yet where it goes says here until when it is under way, and the page asks for frames until the latest of them
export class Passing {
  untilS: Seconds = -Infinity;
  private readonly pictures = new PicturesStood();
  private from?: string;
  private isWhole = false;
  constructor(public nowS: Seconds = 0) {}

  // source: `from` names where the eye stands and looks
  frame(nowS: Seconds, from?: string): this {
    this.isWhole = passesUnseen(this.pictures.next(nowS), ARRIVES_S) || from !== undefined && from === this.from;
    this.from = from;
    this.nowS = nowS;
    return this;
  }
  // source: picture/screen.gpu.ts PASS_MS, where the eye stands the light passes from one whole picture into the next by itself. A share that went up under it made its whole place new at each step: 4 times for each air and sky of a slow arrival at Earth (2 January 2027), and no ray lived to the end of a round
  get ofLight(): Passing | undefined { return this.isWhole ? undefined : this; }
  until(endS: Seconds): void { this.untilS = Math.max(this.untilS, endS); }
}

// source: OURS, a clock that came over from the worker is its numbers alone; less than this is the rounding of its seconds
const CLOCK_ROUNDING_S: Seconds = 1e-7;
export const isUnderWay = ({ nowS, untilS }: Pick<Passing, 'nowS' | 'untilS'>): boolean => untilS - nowS > CLOCK_ROUNDING_S;

// source: OURS, the share after this frame of what goes to `to`; with no time told it is there at once
export function passes(passing: Passing | undefined, share: UnitInterval, to: UnitInterval, beforeS: Seconds | undefined, overS: Seconds = ARRIVES_S): UnitInterval {
  if (!passing || beforeS === undefined) return to;
  const left = to - share, step = Math.min(LONGEST_STEP, Math.max(0, passing.nowS - beforeS) / overS);
  if (Math.abs(left) <= step + ROUNDING) return to;
  passing.until(passing.nowS + (Math.abs(left) - step) * overS);
  return share + Math.sign(left) * step;
}

// source: OURS, the error that is allowed goes by a factor of e in the time in which a level arrives, so a level passes over seven pictures at the least
export function easedErrorPx(passing: Passing | undefined, shownPx: Pixels | undefined, askedPx: Pixels, beforeS: Seconds | undefined): Pixels {
  if (!passing || shownPx === undefined || beforeS === undefined) return askedPx;
  const step = Math.exp(Math.min(LONGEST_STEP, Math.max(0, passing.nowS - beforeS) / ARRIVES_S));
  // source: OURS, never more than twice finer than there is room for
  const errorPx = askedPx > shownPx ? Math.max(askedPx / 2, Math.min(askedPx, shownPx * step)) : Math.max(askedPx, shownPx / step);
  if (errorPx !== askedPx) passing.until(passing.nowS + ARRIVES_S * Math.abs(Math.log(askedPx / errorPx)));
  return errorPx;
}


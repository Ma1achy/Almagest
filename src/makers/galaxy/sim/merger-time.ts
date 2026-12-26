/**
 * A merger's stage from the universe's time. The merger has a moment at which it stood at stage 0; the stage is the time since
 * then, so it is the same however that time was reached. After the last stage it begins again.
 */
import { MERGER_MAX_MTIME } from '../../../engine/config';
import { steps, window, YEAR_S, type Moment } from '../../../universe/clock';
import { MERGER_TIME_UNIT_MYR } from './merger-sim';

/** Seconds of world time in one unit of the stage. */
export const STAGE_SECONDS = MERGER_TIME_UNIT_MYR * 1e6 * YEAR_S;
const LENGTH = steps(MERGER_MAX_MTIME * STAGE_SECONDS);

export const stageStart = (now: Moment, stage: number): Moment => now - steps(stage * STAGE_SECONDS);
/** To a thousandth, as the panel and saved scenes hold it. */
export const stageAt = (now: Moment, start: Moment) => Number((window(now, LENGTH, start).share * MERGER_MAX_MTIME).toFixed(3));

/** The start of a merger whose stage a person may also set by hand: a stage it did not give itself moves the start. */
export class MergerTimeline {
  start: Moment = 0n;
  private given?: number;
  /** Stage at `to`, for a merger that stands at `stage` now. */
  play(now: Moment, to: Moment, stage: number): number {
    if (stage !== this.given) this.start = stageStart(now, stage);
    return this.given = stageAt(to, this.start);
  }
}

const MYR = 1e6 * YEAR_S;
const elapsedMyr = (now: Moment, start: Moment, last: number) => Number((window(now, steps(last * MYR), start).share * last).toFixed(3));
export const myrAt = (now: Moment, initialMyr: number, lastMyr: number) => elapsedMyr(now, -steps(initialMyr * MYR), lastMyr);
/** The same for a scene that counts Myr: a ring since its passage, a group since it was set going. After `last` it begins again. */
export class MyrTimeline {
  start: Moment = 0n;
  private given?: number;
  play(now: Moment, to: Moment, myr: number, last: number): number {
    if (myr !== this.given) this.start = now - steps(myr * MYR);
    return this.given = elapsedMyr(to, this.start, last);
  }
}

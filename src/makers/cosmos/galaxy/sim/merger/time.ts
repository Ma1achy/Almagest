import { MERGER_MAX_MTIME } from './settings';
import { steps, window, YEAR_S, type Moment } from '../../../../../universe/time/clock';
import { MERGER_TIME_UNIT_MYR } from './dynamics/collisions';

export const STAGE_SECONDS = MERGER_TIME_UNIT_MYR * 1e6 * YEAR_S;
const LENGTH = steps(MERGER_MAX_MTIME * STAGE_SECONDS);

export const stageStart = (now: Moment, stage: number): Moment => now - steps(stage * STAGE_SECONDS);
export const stageAt = (now: Moment, start: Moment) => Number((window(now, LENGTH, start).share * MERGER_MAX_MTIME).toFixed(3));

export class MergerTimeline {
  start: Moment = 0n;
  private given?: number;
  play(now: Moment, to: Moment, stage: number): number {
    if (stage !== this.given) this.start = stageStart(now, stage);
    return this.given = stageAt(to, this.start);
  }
}

const MYR = 1e6 * YEAR_S;
const elapsedMyr = (now: Moment, start: Moment, last: number) => Number((window(now, steps(last * MYR), start).share * last).toFixed(3));
export const myrAt = (now: Moment, initialMyr: number, lastMyr: number) => elapsedMyr(now, -steps(initialMyr * MYR), lastMyr);
export class MyrTimeline {
  start: Moment = 0n;
  private given?: number;
  play(now: Moment, to: Moment, myr: number, last: number): number {
    if (myr !== this.given) this.start = now - steps(myr * MYR);
    return this.given = elapsedMyr(to, this.start, last);
  }
}

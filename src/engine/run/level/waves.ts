import { ARRIVES_S, type Passing } from './passing';

// source: OURS, what comes late to a picture that stands comes in waves: each fade has the picture drawn anew in every frame, so at least three parts of four are left without one
export const WAVES_APART_S = 4 * ARRIVES_S;

export class Waves {
  passing?: Passing;
  private begunS = -Infinity;
  private open = true;

  frame(passing: Passing | undefined): void {
    this.passing = passing;
    this.open = !passing || passing.nowS - this.begunS >= WAVES_APART_S;
  }

  takes(): boolean {
    const { passing, open } = this;
    if (passing && open) this.begunS = passing.nowS;
    else passing?.until(this.begunS + WAVES_APART_S);
    return open;
  }
}

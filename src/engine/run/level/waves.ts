import { ARRIVES_S } from './passing';

// source: OURS, what comes late to a picture that stands comes in waves: each fade has the picture drawn anew in every frame, so at least three parts of four are left without one
export const WAVES_APART_S = 4 * ARRIVES_S;

export class Waves {
  nowS = 0;
  // source: OURS, a fade goes on only in frames that are drawn, and one that is under way or waits for its wave has to ask for the next
  moving = false;
  private begunS = -Infinity;
  private open = true;

  frame(nowS: number): void {
    this.nowS = nowS;
    this.moving = false;
    this.open = nowS - this.begunS >= WAVES_APART_S;
  }

  takes(): boolean {
    if (this.open) this.begunS = this.nowS;
    return this.open;
  }
}

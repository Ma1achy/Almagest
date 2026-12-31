// source: OURS, a processor draws a picture in tens of seconds and makes the pieces of it with the same cores, so drawing takes one part in five while pieces are late
const SHARE = 4;

export class PiecesFirst {
  private begunMs = 0;
  private endedMs = -Infinity;
  private tookMs = 0;
  private drawing = 0;

  holds(late: number, nowMs: number): boolean {
    return late > 0 && (this.drawing > 0 || nowMs - this.endedMs < SHARE * this.tookMs);
  }
  begin(nowMs: number): void {
    if (!this.drawing++) this.begunMs = nowMs;
  }
  end(nowMs: number): void {
    if (--this.drawing) return;
    this.endedMs = nowMs;
    this.tookMs = nowMs - this.begunMs;
  }
}

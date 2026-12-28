import { causeOf, COST } from './spike-cause.dev';

export const COLUMNS = ['frame', 'atMs', 'gapMs', 'pageMs', 'advanceMs', 'prepareMs', 'chooseMs', 'receiveMs', 'viewMs', 'uploadMs', 'submitMs',
  'answeredAtMs', 'answerMs', 'workerMs', 'askMs', 'pickMs', 'makeMs', 'chipMs', 'writtenBytes', 'compiling', 'compiled',
  'collectionMs', 'longTaskMs', 'heapFellBytes', 'jobs', 'jobsMs', 'longestJobMs', 'late', 'waitedChip'] as const;
export type Column = typeof COLUMNS[number];
export type FrameRow = Record<Column, number>;
const at = Object.fromEntries(COLUMNS.map((name, i) => [name, i])) as Record<Column, number>;

export const KEPT_FRAMES = 240, KEPT_SPIKES = 32;
export const BEFORE = 8, AFTER = 4;
// source: W3C Long Tasks API, a task of more than 50 ms is long
export const LATE_MS = 50;

export interface Spike { frame: number; atMs: number; costMs: number; cause: string; job: string; rows: FrameRow[] }

export class FrameRing {
  private readonly numbers = new Float64Array(KEPT_FRAMES * COLUMNS.length);
  private readonly names = new Array<string>(KEPT_FRAMES).fill('');
  private written = 0;
  private judged = 0;
  overMs = LATE_MS;
  readonly spikes: Spike[] = [];
  readonly causes = new Map<string, { count: number; totalMs: number; longestMs: number }>();

  get frames() { return this.written; }

  open() {
    this.judge(this.written - AFTER);
    const slot = this.written++ % KEPT_FRAMES;
    this.numbers.fill(0, slot * COLUMNS.length, (slot + 1) * COLUMNS.length);
    this.names[slot] = '';
    return this.written - 1;
  }
  set(row: number, column: Column, value: number) { this.numbers[row % KEPT_FRAMES * COLUMNS.length + at[column]] = value; }
  get(row: number, column: Column) { return this.numbers[row % KEPT_FRAMES * COLUMNS.length + at[column]]!; }
  name(row: number, job: string) { this.names[row % KEPT_FRAMES] = job; }

  chip(frame: number, ms: number) {
    for (let i = this.first; i < this.written; i++) if (this.get(i, 'frame') === frame) { this.set(i, 'chipMs', ms); return; }
  }
  private get first() { return Math.max(0, this.written - KEPT_FRAMES); }

  row(i: number): FrameRow {
    return Object.fromEntries(COLUMNS.map(name => [name, this.get(i, name)])) as FrameRow;
  }
  rows(from = 0, to = this.written) {
    const out: FrameRow[] = [];
    for (let i = Math.max(from, this.first); i < Math.min(to, this.written); i++) out.push(this.row(i));
    return out;
  }

  judge(upTo = this.written) {
    for (let i = Math.max(this.judged, this.first); i < upTo; i++) {
      this.judged = i + 1;
      let costMs = 0;
      for (let k = 0; k < COST.length; k++) costMs = Math.max(costMs, this.get(i, COST[k]!));
      if (costMs <= this.overMs) continue;
      const row = this.row(i), job = this.names[i % KEPT_FRAMES]!, cause = causeOf(row, job), tally = this.causes.get(cause) ?? { count: 0, totalMs: 0, longestMs: 0 };
      this.causes.set(cause, { count: tally.count + 1, totalMs: tally.totalMs + costMs, longestMs: Math.max(tally.longestMs, costMs) });
      this.spikes.push({ frame: row.frame, atMs: row.atMs, costMs, cause, job, rows: this.rows(i - BEFORE, i + 1 + AFTER) });
      if (this.spikes.length > KEPT_SPIKES) this.spikes.shift();
    }
  }
}
export const frameRing = new FrameRing();

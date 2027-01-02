import { FRAME_POINT_WORDS, type RowRun } from '../picture/contract';
import { emptyPoint } from '../picture/row-edits';
import { Ranges } from '../volume/tree/ranges';

const TABLE_WORD = 6;
// source: OURS, the list is laid out anew when more than a third of it stands empty
const MOST_EMPTY = 1 / 3, SMALL = 4096;

export interface PointBlock { readonly rows: Float32Array<ArrayBuffer>; readonly general: number }
export interface SlotNews { readonly rows: Float32Array<ArrayBuffer>; readonly runs?: readonly RowRun[] }

const pointsOf = ({ rows }: PointBlock) => rows.length / FRAME_POINT_WORDS;

export class WebSlots {
  private places = new Ranges();
  private held = new Map<PointBlock, number>();
  private bandRows = -1;

  get count(): number { return this.places.end; }

  clear(): void {
    this.places = new Ranges();
    this.held = new Map();
  }

  take(blocks: readonly PointBlock[], bandRows: number, whole: boolean): SlotNews | undefined {
    const wanted = new Set(blocks.filter(({ rows }) => rows.length)), live = [...wanted].reduce((sum, block) => sum + pointsOf(block), 0);
    const left: RowRun[] = [], came: PointBlock[] = [];
    if (whole || bandRows !== this.bandRows) this.clear();
    this.bandRows = bandRows;
    const anew = this.held.size === 0;
    for (const [block, first] of this.held) if (!wanted.has(block)) {
      this.places.give(first, pointsOf(block));
      this.held.delete(block);
      left.push({ first, count: pointsOf(block) });
    }
    for (const block of wanted) if (!this.held.has(block)) {
      this.held.set(block, this.places.take(pointsOf(block)));
      came.push(block);
    }
    if (!anew && (this.count - live > MOST_EMPTY * this.count && this.count > SMALL)) return this.take(blocks, bandRows, true);
    if (anew) return { rows: this.written(came, []) };
    if (!came.length && !left.length) return undefined;
    const empty = this.stillEmpty(left, came);
    return { rows: this.written(came, empty), runs: [...came.map(block => ({ first: this.held.get(block)!, count: pointsOf(block) })), ...empty] };
  }

  private stillEmpty(left: readonly RowRun[], came: readonly PointBlock[]): RowRun[] {
    const taken = came.map(block => ({ first: this.held.get(block)!, count: pointsOf(block) })).sort((a, b) => a.first - b.first), out: RowRun[] = [];
    for (const run of left) {
      const end = Math.min(run.first + run.count, this.count);
      let at = run.first;
      for (const { first, count } of taken) {
        if (first >= end || first + count <= at) continue;
        if (first > at) out.push({ first: at, count: first - at });
        at = first + count;
      }
      if (at < end) out.push({ first: at, count: end - at });
    }
    return out;
  }

  private written(came: readonly PointBlock[], empty: readonly RowRun[]): Float32Array<ArrayBuffer> {
    const points = came.reduce((sum, block) => sum + pointsOf(block), 0) + empty.reduce((sum, { count }) => sum + count, 0);
    const rows = new Float32Array(points * FRAME_POINT_WORDS), words = new Uint32Array(rows.buffer);
    let at = 0;
    for (const block of came) {
      rows.set(block.rows, at);
      let row = this.bandRows + this.held.get(block)! * FRAME_POINT_WORDS / 4;
      for (const end = at + block.rows.length; at < end; at += FRAME_POINT_WORDS, row += FRAME_POINT_WORDS / 4) words[at + TABLE_WORD] = row;
    }
    for (; at < rows.length; at += FRAME_POINT_WORDS) emptyPoint(rows, words, at);
    return rows;
  }
}

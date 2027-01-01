import { roomyBuffer } from '../../memory/grown.gpu';
import { SentBytes } from '../../memory/sent.gpu';
import type { FlatEdits, Run } from './index';
import { ROWS_A_FRAME_BYTES, besideOthers } from './places';

export interface Ahead { readonly buffer: GPUBuffer; readonly runs: readonly Run[]; readonly done: () => void }
type Edits = readonly (FlatEdits | undefined)[];
interface Brought { edits?: Edits; rowsBytes?: number; structurePiece?: unknown }
export interface LaterRows { readonly laterRows: true; readonly edits: Edits; readonly rowsBytes?: number }
interface Held<T> { readonly news: T; readonly edits: Edits; readonly words: number; readonly boundBytes: number; sent: number; buffer?: GPUBuffer }

const wordsIn = (edits: Edits) => edits.reduce((sum, edit) => sum + (edit?.data.length ?? 0), 0);

export function writeRows(queue: GPUQueue, buffer: GPUBuffer, at: number, data: ArrayBuffer, from: number, bytes: number) {
  queue.writeBuffer(buffer, at, data, from, bytes);
  const sent = SentBytes.of(queue);
  if (sent) sent.rows += bytes;
}

// source: OURS, rows that are more than a frame may send lie beside the tables first, a part in each frame, and what they belong to is taken once all of them are there
export class RowsAhead<T extends Brought> {
  private readonly held: Held<T | LaterRows>[] = [];
  constructor(private readonly device: () => GPUDevice, private readonly limitBytes: () => number, private readonly lays: () => readonly number[], private readonly later: readonly number[] = [], private readonly needsRoom?: (edits: Edits) => boolean) {}

  get holds() { return this.held.length > 0; }
  get waitingBytes() { return this.held.reduce((sum, { words, sent }) => sum + 4 * (words - sent), 0); }

  hold(news: T, othersBytes = 0, stands = true) {
    const lays = this.lays(), edits = (news.edits ?? []).map((edit, table) => lays.includes(table) ? edit : undefined), words = wordsIn(edits), boundBytes = news.rowsBytes ?? ROWS_A_FRAME_BYTES;
    if (!this.holds && this.fits(words, besideOthers(boundBytes, othersBytes)) && !this.needsRoom?.(news.edits ?? [])) return false;
    // source: OURS, where no picture stands yet the ground does not wait for the water: that is empty at first and comes as the next piece of news
    if (!stands && this.later.some(table => edits[table])) {
      const all = news.edits!;
      this.add({ ...news, edits: all.map((edit, table) => edit && this.later.includes(table) ? { count: 0, spans: new Uint32Array(0), data: new Uint32Array(0) } : edit) }, lays);
      this.add({ laterRows: true, edits: all.map((edit, table) => this.later.includes(table) ? edit : undefined), rowsBytes: news.rowsBytes }, lays);
    } else this.add(news, lays);
    return true;
  }

  private add(news: T | LaterRows, lays: readonly number[]) {
    const edits = (news.edits ?? []).map((edit, table) => lays.includes(table) ? edit : undefined);
    this.held.push({ news, edits, words: wordsIn(edits), boundBytes: news.rowsBytes ?? ROWS_A_FRAME_BYTES, sent: 0 });
  }

  private fits(words: number, boundBytes: number) { return 4 * words <= boundBytes || 4 * words > this.limitBytes(); }

  // source: OURS, the bound is one for all that goes in a frame, so at most one of those that wait is taken in it
  next(othersBytes = 0, ready?: (edits: Edits) => boolean): { news: T | LaterRows; ahead?: (Ahead | undefined)[] } | undefined {
    const first = this.held[0];
    if (ready && !ready(first?.news.edits ?? [])) return;
    if (!first) return;
    const { news, edits, words } = first, boundBytes = besideOthers(first.boundBytes, othersBytes);
    if (this.fits(words, boundBytes)) { this.held.shift(); return { news }; }
    const device = this.device(), buffer = first.buffer ??= roomyBuffer(device, 'Rows ahead', 4 * words, this.limitBytes(), 4 * words);
    const end = Math.min(words, first.sent + Math.floor(boundBytes / 4));
    let at = 0;
    for (const edit of edits) if (edit) {
      const { data } = edit, from = Math.max(first.sent, at), to = Math.min(end, at + data.length);
      if (to > from) writeRows(device.queue, buffer, 4 * from, data.buffer, data.byteOffset + 4 * (from - at), 4 * (to - from));
      at += data.length;
    }
    first.sent = end;
    if (end < words) return;
    this.held.shift();
    let start = 0, left = edits.filter(edit => edit).length;
    const done = () => { if (!--left) buffer.destroy(); };
    return { news, ahead: edits.map(edit => {
      if (!edit) return;
      const runs: Run[] = [];
      for (let i = 0; i < edit.spans.length; i += 2) {
        const from = edit.spans[i]!, to = edit.spans[i + 1]!;
        runs.push({ from, to, at: start });
        start += to - from;
      }
      return { buffer, runs, done };
    }) };
  }

  close() {
    for (const { buffer } of this.held) buffer?.destroy();
    this.held.length = 0;
  }
}

// source: OURS, what of a run of rows lies beside the table is copied on the chip, and only the rest is written
export function parted(from: number, to: number, runs: readonly Run[], copy: (run: Run) => void, write: (from: number, to: number) => void) {
  let low = 0, high = runs.length;
  while (low < high) { const mid = low + high >> 1; if (runs[mid]!.to > from) high = mid; else low = mid + 1; }
  for (let at = from; at < to;) {
    const run = runs[low++];
    if (!run || run.from >= to) { write(at, to); return; }
    if (run.from > at) write(at, run.from);
    const start = Math.max(at, run.from), end = Math.min(to, run.to);
    if (end > start) copy({ from: start, to: end, at: run.at + start - run.from });
    at = Math.max(at, end);
  }
}

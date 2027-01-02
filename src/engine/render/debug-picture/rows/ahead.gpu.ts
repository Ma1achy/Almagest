import { roomyBuffer } from '../../memory/grown.gpu';
import { SentBytes } from '../../memory/sent.gpu';
import { writeInPieces } from '../../memory/transfer.gpu';
import type { FlatEdits } from './index';
import { ROWS_A_FRAME_BYTES } from './places';

export interface Run { readonly from: number; readonly to: number; readonly at: number; readonly buffer: GPUBuffer }
export interface Ahead { readonly runs: readonly Run[]; readonly done: () => void }

type Edits = readonly (FlatEdits | undefined)[];
interface Brought { edits?: Edits; rowsBytes?: number; structurePiece?: unknown }
export interface LaterRows { readonly laterRows: true; readonly edits: Edits; readonly rowsBytes?: number }
interface Held<T> { readonly news: T; readonly edits: Edits; readonly words: number; readonly boundBytes: number; sent: number; buffers: GPUBuffer[] }

const wordsIn = (edits: Edits) => edits.reduce((sum, edit) => sum + (edit?.data.length ?? 0), 0);

export function writeRows(queue: GPUQueue, buffer: GPUBuffer, at: number, data: ArrayBuffer, from: number, bytes: number) {
  writeInPieces(queue, buffer, at, data, from, bytes);
  const sent = SentBytes.of(queue);
  if (sent) sent.rows += bytes;
}

// source: OURS, rows that are more than a frame may send lie beside the tables first, a part in each frame, and what they belong to is taken once all of them are there
export class RowsAhead<T extends Brought> {
  private readonly held: Held<T | LaterRows>[] = [];
  constructor(private readonly device: () => GPUDevice, private readonly limitBytes: () => number, private readonly lays: () => readonly number[], private readonly later: readonly number[] = [], private readonly needsRoom?: (edits: Edits) => boolean, private readonly stageEdits = false) {}

  get holds() { return this.held.length > 0; }
  get waitingBytes() { return this.held.reduce((sum, { words, sent }) => sum + 4 * (words - sent), 0); }

  hold(news: T, othersBytes = 0, stands = true) {
    const lays = this.lays(), edits = (news.edits ?? []).map((edit, table) => lays.includes(table) ? edit : undefined), words = wordsIn(edits), boundBytes = news.rowsBytes ?? ROWS_A_FRAME_BYTES;
    if (!this.holds && this.direct(words, Math.max(0, boundBytes - othersBytes)) && !this.needsRoom?.(news.edits ?? [])) return false;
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
    this.held.push({ news, edits, words: wordsIn(edits), boundBytes: news.rowsBytes ?? ROWS_A_FRAME_BYTES, sent: 0, buffers: [] });
  }

  private direct(words: number, boundBytes: number) {
    return !words || !this.stageEdits && 4 * words <= boundBytes;
  }

  // source: OURS, the bound is one for all that goes in a frame, so at most one of those that wait is taken in it
  next(spentBytes = 0, ready?: (edits: Edits) => boolean): { news: T | LaterRows; ahead?: (Ahead | undefined)[] } | undefined {
    const first = this.held[0];
    if (ready && !ready(first?.news.edits ?? [])) return;
    if (!first) return;
    const { news, edits, words, buffers } = first, boundBytes = Math.max(0, first.boundBytes - spentBytes);
    if (!first.sent && this.direct(words, boundBytes)) { this.held.shift(); return { news }; }
    if (boundBytes < 4) return;
    const device = this.device(), limitBytes = this.limitBytes(), bufferWords = 4 * Math.floor(limitBytes / 16);
    const end = Math.min(words, first.sent + Math.floor(boundBytes / 4));
    let at = 0;
    for (const edit of edits) if (edit) {
      const { data } = edit, to = Math.min(end, at + data.length);
      for (let from = Math.max(first.sent, at); from < to;) {
        const part = Math.floor(from / bufferWords), offset = from % bufferWords;
        const bytes = 4 * Math.min(bufferWords, words - part * bufferWords);
        const buffer = buffers[part] ??= roomyBuffer(device, 'Rows ahead', bytes, limitBytes, bytes);
        const count = Math.min(to - from, bufferWords - offset);
        writeRows(device.queue, buffer, 4 * offset, data.buffer, data.byteOffset + 4 * (from - at), 4 * count);
        from += count;
      }
      at += data.length;
    }
    first.sent = end;
    if (end < words) return;
    this.held.shift();
    let start = 0, left = edits.filter(edit => edit?.data.length).length;
    const done = () => { if (!--left) for (const buffer of buffers) buffer.destroy(); };
    return { news, ahead: edits.map(edit => {
      if (!edit?.data.length) return;
      const runs: Run[] = [];
      for (let i = 0; i < edit.spans.length; i += 2) {
        const end = edit.spans[i + 1]!;
        for (let from = edit.spans[i]!; from < end;) {
          const part = Math.floor(start / bufferWords), at = start % bufferWords;
          const count = Math.min(end - from, bufferWords - at);
          runs.push({ from, to: from + count, at, buffer: buffers[part]! });
          start += count;
          from += count;
        }
      }
      return { runs, done };
    }) };
  }

  close() {
    for (const { buffers } of this.held) for (const buffer of buffers) buffer.destroy();
    this.held.length = 0;
  }
}

import { WITH_ROOM } from '../../memory/room';
import type { Ahead } from './ahead.gpu';

export interface FlatEdits {
  count: number;
  spans: Uint32Array<ArrayBuffer>;
  data: Uint32Array<ArrayBuffer>;
}

// source: OURS, words of a table that lie beside it on the chip already, and where
export interface Run { readonly from: number; readonly to: number; readonly at: number }

// source: OURS, 4 KB, less than a row of ground; copying what lies between two changes costs less than one more write
const JOINED_WORDS = 1_024;

export class FlatRows {
  words = new Uint32Array(0);
  floats = new Float32Array(0);
  count = 0;
  pass = 0;
  allocatedBytes = 0;
  version = 0;
  private sent = 0;
  private known = 0;
  private spans = new Uint32Array(16);
  private end = 0;
  ahead?: Ahead;
  private writes = 0;
  private written = new Uint32Array(0);
  constructor(readonly stride: number, capacity = 0) { this.reserve(capacity); }

  reserve(rows: number) {
    const need = rows * this.stride;
    if (need <= this.words.length) return;
    const words = new Uint32Array(this.stride * Math.max(Math.ceil(rows * WITH_ROOM), 2 * this.words.length / this.stride, 16));
    this.allocatedBytes += words.byteLength;
    words.set(this.words);
    this.words = words;
    this.floats = new Float32Array(words.buffer);
  }

  // source: OURS, counted where the words go out to the chip, so that a row that waits keeps the number of the one drawn; nought was never sent
  writtenVersionOf(row: number) { return this.written[row] ?? 0; }
  waits(row: number) {
    for (let i = 0; i < this.end; i += 2) if (this.spans[i]! < (row + 1) * this.stride && this.spans[i + 1]! > row * this.stride) return true;
    return false;
  }

  get changed() {
    if (this.sent !== this.count) return true;
    for (let i = 0; i < this.end; i += 2) if (this.spans[i]! < this.count * this.stride) return true;
    return false;
  }
  get dirtyFrom() {
    let min = Math.min(this.sent, this.count) * this.stride;
    for (let i = 0; i < this.end; i += 2) if (this.spans[i]! < min) min = this.spans[i]!;
    return min;
  }
  get bytes() { return this.count * this.stride * 4; }
  clear() { this.count = 0; this.pass++; }
  upTo(count: number) {
    if (count <= this.count) return;
    this.reserve(count);
    this.count = count;
  }
  next() {
    const at = this.count++ * this.stride;
    if (at >= this.words.length) this.reserve(this.count);
    return at;
  }

  dirty(at: number, limit = at + this.stride) {
    this.version++;
    if (this.end && at === this.spans[this.end - 1]) { this.spans[this.end - 1] = limit; return; }
    if (this.end === this.spans.length) {
      const more = new Uint32Array(2 * this.end);
      more.set(this.spans);
      this.spans = more;
    }
    this.spans[this.end++] = at;
    this.spans[this.end++] = limit;
  }

  discardAfter(count: number) {
    this.pass++;
    this.count = count;
  }

  trimmed(bytes: number) {
    const first = Math.floor(bytes / 4);
    if (first < this.known) this.dirty(first, this.known);
  }

  clean() { this.sent = this.count; this.end = 0; }

  take(): FlatEdits | undefined {
    if (!this.changed) return;
    const spans = this.spans.slice(0, this.end);
    let size = 0;
    for (let i = 0; i < this.end; i += 2) size += spans[i + 1]! - spans[i]!;
    const data = new Uint32Array(size);
    for (let i = 0, offset = 0; i < this.end; i += 2) {
      const a = spans[i]!, b = spans[i + 1]!;
      data.set(this.words.subarray(a, b), offset);
      offset += b - a;
    }
    this.clean();
    return { count: this.count, spans, data };
  }

  apply({ count, spans, data }: FlatEdits, ahead?: Ahead) {
    this.count = count;
    // source: OURS, rows that changed again before they were laid are written from the page
    const old = this.ahead;
    if (ahead) old?.done();
    this.ahead = ahead ? { ...ahead, runs: [...ahead.runs].sort((a, b) => a.from - b.from) } : old && { ...old, runs: old.runs.filter(({ from, to }) => { for (let i = 0; i < spans.length; i += 2) if (spans[i]! < to && spans[i + 1]! > from) return false; return true; }) };
    this.known = spans.reduce((most, at) => Math.max(most, at), this.known);
    if (!this.words.length && spans.length === 2 && spans[0] === 0 && data.byteLength === this.bytes) {
      this.words = data;
      this.floats = new Float32Array(data.buffer);
      this.dirty(0, data.length);
      return;
    }
    this.reserve(Math.max(count, Math.ceil(this.known / this.stride)));
    for (let i = 0, offset = 0; i < spans.length; i += 2) {
      const a = spans[i]!, b = spans[i + 1]!;
      this.words.set(data.subarray(offset, offset + b - a), a);
      offset += b - a;
      this.dirty(a, b);
    }
  }

  flush(fresh: boolean, send: (fromWord: number, toWord: number) => void) {
    const limit = this.count * this.stride;
    if (fresh) {
      this.end = 0;
      this.dirty(0, Math.max(limit, this.known));
    }
    const joined = this.ahead ? 0 : JOINED_WORDS;
    let bytes = 0, owed = 0, from = 0, to = 0;
    const write = () => {
      if (to > from) {
        send(from, to);
        const last = Math.ceil(to / this.stride);
        if (last > this.written.length) {
          const more = new Uint32Array(Math.max(last, 2 * this.written.length));
          more.set(this.written);
          this.written = more;
        }
        this.written.fill(++this.writes, Math.floor(from / this.stride), last);
      }
      bytes += 4 * (to - from);
    };
    for (let i = 0; i < this.end; i += 2) {
      const a = this.spans[i]!, b = this.spans[i + 1]!, end = Math.min(b, limit);
      if (end > a) {
        if (a >= from && a <= to + joined && to > from) to = Math.max(to, end);
        else { write(); from = a; to = end; }
      }
      if (b > limit) {
        this.spans[owed++] = Math.max(a, limit);
        this.spans[owed++] = b;
      }
    }
    write();
    this.sent = this.count;
    this.end = owed;
    return bytes;
  }
}

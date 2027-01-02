import { WITH_ROOM } from '../../memory/room';
import { reviseAhead } from './ahead';
import type { Ahead } from './ahead.gpu';

export interface FlatEdits {
  count: number;
  spans: Uint32Array<ArrayBuffer>;
  data: Uint32Array<ArrayBuffer>;
}

// source: OURS, each change that stands alone is a copy of its own on the chip. Changes with at most 4 KB between them, less than a row of ground, go as one, the nearest first, until what lies between is a quarter of what changed
const JOINED_WORDS = 1_024, JOINED_SHARE = 1 / 4;
const PUT_APART = 64;

export function joinedSpans(spans: Uint32Array): Uint32Array<ArrayBuffer> {
  const order = Array.from({ length: spans.length / 2 }, (_, i) => i).sort((a, b) => spans[2 * a]! - spans[2 * b]!);
  const runs: [from: number, to: number][] = [];
  for (const i of order) {
    const from = spans[2 * i]!, to = spans[2 * i + 1]!, last = runs.at(-1);
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else runs.push([from, to]);
  }
  const between = (i: number) => runs[i + 1]![0] - runs[i]![1];
  let room = JOINED_SHARE * runs.reduce((sum, [from, to]) => sum + to - from, 0);
  const closed = new Set<number>();
  for (const i of Array.from({ length: runs.length - 1 }, (_, i) => i).filter(i => between(i) <= JOINED_WORDS).sort((a, b) => between(a) - between(b))) {
    room -= between(i);
    if (room < 0) break;
    closed.add(i);
  }
  return Uint32Array.from(runs.flatMap(([from, to], i) => [...closed.has(i - 1) ? [] : [from], ...closed.has(i) ? [] : [to]]));
}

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

  // source: OURS, whole rows as the chip reads them, in the order that is asked; only those that differ go out again
  lay(words: Uint32Array, order?: Uint16Array, first = this.count): number {
    const { stride } = this, rows = order?.length ?? words.length / stride;
    this.upTo(first + rows);
    for (let n = 0; n < rows; n++) {
      const from = (order ? order[n]! : n) * stride, to = (first + n) * stride, { words: laid } = this;
      let k = 0;
      while (k < stride && laid[to + k] === words[from + k]) k++;
      if (k === stride) continue;
      for (; k < stride; k++) laid[to + k] = words[from + k]!;
      this.dirty(to);
    }
    return first;
  }

  // source: OURS, of a row that stays in its place only the words that changed go out again, those with less than a line of texels between them together
  renew(at: number, next: Uint32Array, from = 0) {
    const { words } = this;
    let begins = -1, ends = -1;
    for (let k = from; k < next.length; k++) {
      if (words[at + k] === next[k]) continue;
      words[at + k] = next[k]!;
      if (begins >= 0 && k - ends > PUT_APART) { this.dirty(at + begins, at + ends + 1); begins = k; }
      if (begins < 0) begins = k;
      ends = k;
    }
    if (begins >= 0) this.dirty(at + begins, at + ends + 1);
  }

  repeat(from: number, first: number, to: number) {
    const { stride } = this;
    this.upTo(to);
    for (let row = first; row < to; row++) {
      const at = row * stride, { words } = this;
      let k = 0;
      while (k < stride && words[at + k] === words[from + k]) k++;
      if (k === stride) continue;
      words.copyWithin(at, from, from + stride);
      this.dirty(at);
    }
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

  releaseAhead() {
    this.ahead?.done();
    this.ahead = undefined;
  }

  trimAhead() {
    const { ahead } = this;
    if (!ahead) return;
    const limit = this.count * this.stride;
    const runs = ahead.runs.filter(run => run.to > limit).map(run =>
      run.from < limit ? { ...run, from: limit, at: run.at + limit - run.from } : run);
    if (runs.length) this.ahead = { ...ahead, runs };
    else this.releaseAhead();
  }

  take(full = false): FlatEdits | undefined {
    if (full) {
      for (let i = 1; i < this.end; i += 2) this.known = Math.max(this.known, this.spans[i]!);
      const end = Math.max(this.known, this.count * this.stride);
      const spans = end ? Uint32Array.of(0, end) : new Uint32Array(0);
      this.clean();
      return { count: this.count, spans, data: this.words.slice(0, end) };
    }
    if (!this.changed) return;
    const spans = joinedSpans(this.spans.subarray(0, this.end));
    this.known = Math.max(this.known, spans.at(-1) ?? 0);
    let size = 0;
    for (let i = 0; i < spans.length; i += 2) size += spans[i + 1]! - spans[i]!;
    const data = new Uint32Array(size);
    for (let i = 0, offset = 0; i < spans.length; i += 2) {
      const a = spans[i]!, b = spans[i + 1]!;
      data.set(this.words.subarray(a, b), offset);
      offset += b - a;
    }
    this.clean();
    return { count: this.count, spans, data };
  }

  apply({ count, spans, data }: FlatEdits, ahead?: Ahead) {
    this.count = count;
    this.ahead = reviseAhead(this.ahead, ahead, spans);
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
    if (fresh && (!this.ahead || this.writes)) {
      this.end = 0;
      this.dirty(0, Math.max(limit, this.known));
    }
    // source: OURS, words that lie beside the table already are joined when they are taken, and a gap between them would be written from here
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

export interface FlatEdits {
  count: number;
  spans: Uint32Array<ArrayBuffer>;
  data: Uint32Array<ArrayBuffer>;
}

export class FlatRows {
  words = new Uint32Array(0);
  floats = new Float32Array(0);
  count = 0;
  pass = 0;
  allocatedBytes = 0;
  private sent = 0;
  private spans = new Uint32Array(16);
  private end = 0;
  constructor(readonly stride: number, capacity = 0) { this.reserve(capacity); }

  reserve(rows: number) {
    const need = rows * this.stride;
    if (need <= this.words.length) return;
    const words = new Uint32Array(Math.max(need, 2 * this.words.length, this.stride * 16));
    this.allocatedBytes += words.byteLength;
    words.set(this.words);
    this.words = words;
    this.floats = new Float32Array(words.buffer);
  }

  get changed() { return !!this.end || this.sent !== this.count; }
  get bytes() { return this.count * this.stride * 4; }
  clear() { this.count = 0; this.pass++; }
  next() {
    const at = this.count++ * this.stride;
    if (at >= this.words.length) this.reserve(this.count);
    return at;
  }

  dirty(at: number, limit = at + this.stride) {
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
    const limit = count * this.stride;
    this.words.fill(0, limit, this.count * this.stride);
    this.count = count;
    while (this.end && this.spans[this.end - 2]! >= limit) this.end -= 2;
    if (this.end && this.spans[this.end - 1]! > limit) this.spans[this.end - 1] = limit;
  }

  private clean() { this.sent = this.count; this.end = 0; }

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

  apply({ count, spans, data }: FlatEdits) {
    this.count = count;
    if (!this.words.length && spans.length === 2 && spans[0] === 0 && data.byteLength === this.bytes) {
      this.words = data;
      this.floats = new Float32Array(data.buffer);
      this.dirty(0, data.length);
      return;
    }
    this.reserve(count);
    for (let i = 0, offset = 0; i < spans.length; i += 2) {
      const a = spans[i]!, b = spans[i + 1]!;
      if (spans.length === 2) this.words.set(data, a);
      else for (let k = a; k < b; k++) this.words[k] = data[offset++]!;
      this.dirty(a, b);
    }
  }

  upload(queue: GPUQueue, buffer: GPUBuffer, fresh: boolean) {
    let bytes = 0;
    if (fresh && this.count) {
      queue.writeBuffer(buffer, 0, this.words.buffer, 0, this.bytes);
      bytes = this.bytes;
    } else for (let i = 0; i < this.end; i += 2) {
      const a = 4 * this.spans[i]!, b = Math.min(this.bytes, 4 * this.spans[i + 1]!);
      if (b <= a) continue;
      queue.writeBuffer(buffer, a, this.words.buffer, a, b - a);
      bytes += b - a;
    }
    this.clean();
    return bytes;
  }
}

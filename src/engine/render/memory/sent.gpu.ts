const counted = new WeakMap<GPUQueue, SentBytes>();

// source: OURS, all that goes from the page to the chip passes the queue of its device, so it is counted there and nowhere else
export class SentBytes {
  total = 0;
  rows = 0;
  private seen = 0;
  private seenRows = 0;
  rowsInFrame = 0;

  static on(queue: GPUQueue) {
    const had = counted.get(queue);
    if (had) return had;
    const sent = new SentBytes(), { writeBuffer, writeTexture } = queue;
    counted.set(queue, sent);
    queue.writeBuffer = (...to: Parameters<GPUQueue['writeBuffer']>) => {
      const [, , data, from = 0, size] = to, { BYTES_PER_ELEMENT: unit = 1 } = data as { readonly BYTES_PER_ELEMENT?: number };
      sent.total += size === undefined ? data.byteLength - unit * from : unit * size;
      writeBuffer.apply(queue, to);
    };
    queue.writeTexture = (...to: Parameters<GPUQueue['writeTexture']>) => {
      sent.total += to[1].byteLength - (to[2].offset ?? 0);
      writeTexture.apply(queue, to);
    };
    return sent;
  }

  static of(queue: GPUQueue) { return counted.get(queue); }

  get inFrame() { return this.total - this.seen; }

  // source: OURS, what stars, matter, crowds and all others but the rows have sent since the last frame
  others() {
    const others = this.total - this.seen - (this.rows - this.seenRows);
    this.rowsInFrame = this.rows - this.seenRows;
    this.seen = this.total;
    this.seenRows = this.rows;
    return others;
  }
}

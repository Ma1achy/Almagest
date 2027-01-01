const counted = new WeakMap<GPUQueue, SentBytes>();

// source: OURS, all that goes from the page to the chip passes the queue of its device, so it is counted there and nowhere else
export class SentBytes {
  total = 0;
  rows = 0;
  private seen = 0;
  private seenRows = 0;

  static on(queue: GPUQueue) {
    const had = counted.get(queue);
    if (had) return had;
    const sent = new SentBytes(), { writeBuffer, writeTexture } = queue;
    counted.set(queue, sent);
    queue.writeBuffer = (...to: Parameters<GPUQueue['writeBuffer']>) => {
      const [, , data, from = 0, size] = to, unit = ArrayBuffer.isView(data) && 'BYTES_PER_ELEMENT' in data ? data.BYTES_PER_ELEMENT as number : 1;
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

  // source: OURS, what stars, matter, crowds and all others but the rows have sent since the last frame
  others() {
    const others = this.total - this.seen - (this.rows - this.seenRows);
    this.seen = this.total;
    this.seenRows = this.rows;
    return others;
  }
}

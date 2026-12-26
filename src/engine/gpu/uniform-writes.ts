type Row = { offset: number; words: Uint32Array; version: number };

export class UniformWrites {
  private rows = new WeakMap<GPUBuffer, Row[]>();
  version = 0;

  revision(buffer: GPUBuffer) {
    return this.rows.get(buffer)?.reduce((n, row) => Math.max(n, row.version), 0) ?? 0;
  }

  forget(buffer?: GPUBuffer) {
    if (buffer) this.rows.delete(buffer);
    else this.rows = new WeakMap();
  }

  write(queue: GPUQueue, buffer: GPUBuffer, offset: number, data: ArrayBufferView) {
    const words = new Uint32Array(data.buffer, data.byteOffset, data.byteLength / 4);
    let rows = this.rows.get(buffer);
    if (!rows) this.rows.set(buffer, rows = []);
    let row = rows.find(r => r.offset === offset && r.words.length === words.length);
    if (!row) {
      for (let i = rows.length - 1; i >= 0; --i) {
        const r = rows[i]!;
        if (offset < r.offset + r.words.byteLength && r.offset < offset + data.byteLength) rows.splice(i, 1);
      }
      row = { offset, words: words.slice(), version: 0 };
      rows.push(row);
    } else {
      let i = 0;
      while (i < words.length && words[i] === row.words[i]) i++;
      if (i === words.length) return;
      row.words.set(words);
    }
    queue.writeBuffer(buffer, offset, data as ArrayBufferView<ArrayBuffer>);
    row.version = ++this.version;
  }

  writer(queue: GPUQueue) {
    return { writeBuffer: (buffer: GPUBuffer, offset: number, data: ArrayBufferView) =>
      this.write(queue, buffer, offset, data) } as GPUQueue;
  }
}

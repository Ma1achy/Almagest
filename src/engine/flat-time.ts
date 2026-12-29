export class FlatTime {
  private readonly query: GPUQuerySet;
  private readonly result: GPUBuffer;
  private readonly read: GPUBuffer;
  readonly stamps: GPURenderPassTimestampWrites;
  private busy = false;
  private closed = false;
  ms: number | null = null;
  frame = 0;

  constructor(device: GPUDevice) {
    this.query = device.createQuerySet({ type: 'timestamp', count: 2 });
    this.stamps = { querySet: this.query, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 };
    this.result = device.createBuffer({ label: 'Flat timestamps', size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
    this.read = device.createBuffer({ label: 'Flat readback', size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  }

  get available() { return !this.busy; }
  resolve(encoder: GPUCommandEncoder) {
    encoder.resolveQuerySet(this.query, 0, 2, this.result, 0);
    encoder.copyBufferToBuffer(this.result, 0, this.read, 0, 16);
  }
  measure(frame: number, ready?: () => void) {
    this.busy = true;
    void this.read.mapAsync(GPUMapMode.READ).then(() => {
      if (this.closed) return;
      const times = new BigUint64Array(this.read.getMappedRange());
      this.ms = Number(times[1]! - times[0]!) / 1e6;
      this.read.unmap();
      this.frame = frame;
      this.busy = false;
      ready?.();
    }, () => { this.ms = null; this.busy = false; });
  }
  destroy() {
    this.closed = true;
    this.query.destroy(); this.result.destroy(); this.read.destroy();
  }
}

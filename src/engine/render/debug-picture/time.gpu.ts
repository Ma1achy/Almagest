import { attempt } from '../../../core/result';
import { noteFailure } from '../../../core/workers/spawn';
export const chipTimes: { onChipTime?: (frame: number, ms: number) => void } = {};
// source: WebGPU 23.1, a query set holds 4096 at most, and a set that is refused takes all that was encoded with it down
const MOST_QUERIES = 4096;
export class FlatTime {
  private query!: GPUQuerySet;
  private result!: GPUBuffer;
  private read!: GPUBuffer;
  private count = 0;
  private together = 1;
  private passes = 0;
  private stamps: GPURenderPassTimestampWrites[] = [];
  private busy = false;
  private closed = false;
  ms: number | null = null;
  readonly eachMs: number[] = [];
  frame = 0;
  pending?: Promise<void>;

  constructor(private readonly device: GPUDevice, private readonly report = chipTimes, private readonly readback?: 'external') {}

  get available() { return !this.busy; }
  get bytes() { return this.closed ? 0 : (this.result?.size ?? 0) + (this.read?.size ?? 0); }

  begin(passes: number) {
    this.together = Math.ceil(2 * passes / MOST_QUERIES);
    this.passes = passes;
    const pairs = Math.ceil(passes / this.together);
    this.count = 2 * pairs;
    if (pairs <= this.stamps.length) return;
    this.release();
    const size = this.count * BigUint64Array.BYTES_PER_ELEMENT;
    this.query = this.device.createQuerySet({ type: 'timestamp', count: this.count });
    this.stamps = Array.from({ length: pairs }, (_, i) => ({
      querySet: this.query, beginningOfPassWriteIndex: 2 * i, endOfPassWriteIndex: 2 * i + 1,
    }));
    this.result = this.device.createBuffer({ label: 'Flat timestamps', size, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
    if (this.readback !== 'external') this.read = this.device.createBuffer({ label: 'Flat readback', size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  }

  forPass(index: number): GPURenderPassTimestampWrites | undefined {
    const whole = this.stamps[Math.floor(index / this.together)], first = index % this.together === 0, last = index % this.together === this.together - 1 || index === this.passes - 1;
    if (!whole || first && last) return whole;
    if (first) return { querySet: whole.querySet, beginningOfPassWriteIndex: whole.beginningOfPassWriteIndex! };
    return last ? { querySet: whole.querySet, endOfPassWriteIndex: whole.endOfPassWriteIndex! } : undefined;
  }

  get readingBytes() { return this.count * BigUint64Array.BYTES_PER_ELEMENT; }

  resolve(encoder: GPUCommandEncoder, into = this.read, offset = 0) {
    encoder.resolveQuerySet(this.query, 0, this.count, this.result, 0);
    encoder.copyBufferToBuffer(this.result, 0, into, offset, this.readingBytes);
  }
  readTimes(mapped: ArrayBuffer, offset = 0) {
    const times = new BigUint64Array(mapped, offset, this.count);
    let elapsedNs = 0n;
    this.eachMs.length = this.count / 2;
    for (let i = 0; i < this.count; i += 2) {
      const passNs = times[i + 1]! - times[i]!;
      this.eachMs[i / 2] = Number(passNs) / 1e6;
      elapsedNs += passNs;
    }
    return this.ms = Number(elapsedNs) / 1e6;
  }
  measure(frame: number, ready?: () => void) {
    this.busy = true;
    const refused = (cause: unknown) => {
      if (this.closed) return;
      this.ms = null;
      this.eachMs.length = 0;
      this.busy = false;
      noteFailure('Could not read graphics timings', cause);
      ready?.();
    };
    const mapping = attempt(() => this.read.mapAsync(GPUMapMode.READ), cause => ({ kind: 'timing', cause } as const));
    if (!mapping.ok) return refused(mapping.error.cause);
    this.pending = mapping.value.then(() => {
      if (this.closed) return;
      const ms = this.readTimes(this.read.getMappedRange());
      this.read.unmap();
      this.frame = frame;
      this.report.onChipTime?.(frame, ms);
      this.busy = false;
      ready?.();
    }, refused);
  }
  private release() {
    this.query?.destroy(); this.result?.destroy(); this.read?.destroy();
  }
  destroy() {
    this.closed = true;
    this.release();
  }
}

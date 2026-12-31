import { attempt } from '../../../core/result';
import { noteFailure } from '../../../core/workers/spawn';
export const chipTimes: { onChipTime?: (frame: number, ms: number) => void } = {};
// source: WebGPU, createQuerySet, the most counts one set may hold
const MOST_COUNTS = 4096;
const heldBy = (count: number) => Array.from({ length: Math.ceil(count / MOST_COUNTS) }, (_, i) => Math.min(MOST_COUNTS, count - i * MOST_COUNTS));
export class FlatTime {
  private sets: GPUQuerySet[] = [];
  private result!: GPUBuffer;
  private read!: GPUBuffer;
  private count = 0;
  private stamps: GPURenderPassTimestampWrites[] = [];
  private busy = false;
  private closed = false;
  ms: number | null = null;
  readonly eachMs: number[] = [];
  frame = 0;
  pending?: Promise<void>;

  constructor(private readonly device: GPUDevice, private readonly report = chipTimes) {}

  get available() { return !this.busy; }

  begin(passes: number) {
    this.count = 2 * passes;
    if (passes <= this.stamps.length) return;
    this.release();
    const size = this.count * BigUint64Array.BYTES_PER_ELEMENT;
    this.sets = heldBy(this.count).map(count => this.device.createQuerySet({ type: 'timestamp', count }));
    this.stamps = Array.from({ length: passes }, (_, i) => {
      const at = 2 * i % MOST_COUNTS;
      return { querySet: this.sets[Math.floor(2 * i / MOST_COUNTS)]!, beginningOfPassWriteIndex: at, endOfPassWriteIndex: at + 1 };
    });
    this.result = this.device.createBuffer({ label: 'Flat timestamps', size, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
    this.read = this.device.createBuffer({ label: 'Flat readback', size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  }

  forPass(index: number) { return this.stamps[index]; }

  resolve(encoder: GPUCommandEncoder) {
    heldBy(this.count).forEach((count, i) => encoder.resolveQuerySet(this.sets[i]!, 0, count, this.result, i * MOST_COUNTS * BigUint64Array.BYTES_PER_ELEMENT));
    encoder.copyBufferToBuffer(this.result, 0, this.read, 0, this.count * BigUint64Array.BYTES_PER_ELEMENT);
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
      const times = new BigUint64Array(this.read.getMappedRange());
      let elapsedNs = 0n;
      this.eachMs.length = this.count / 2;
      for (let i = 0; i < this.count; i += 2) {
        const passNs = times[i + 1]! - times[i]!;
        this.eachMs[i / 2] = Number(passNs) / 1e6;
        elapsedNs += passNs;
      }
      this.ms = Number(elapsedNs) / 1e6;
      this.read.unmap();
      this.frame = frame;
      this.report.onChipTime?.(frame, this.ms);
      this.busy = false;
      ready?.();
    }, refused);
  }
  private release() {
    for (const set of this.sets) set.destroy();
    this.result?.destroy(); this.read?.destroy();
  }
  destroy() {
    this.closed = true;
    this.release();
  }
}

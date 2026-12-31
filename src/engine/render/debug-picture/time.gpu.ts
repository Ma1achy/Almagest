import { attempt } from '../../../core/result';
import { noteFailure } from '../../../core/workers/spawn';
export const chipTimes: { onChipTime?: (frame: number, ms: number) => void } = {};
// source: WebGPU 1.0, maximum query count of a query set
export const MOST_QUERIES = 4096;

export class FlatTime {
  private query!: GPUQuerySet;
  private result!: GPUBuffer;
  private read!: GPUBuffer;
  private count = 0;
  private passes = 0;
  private together = 1;
  private held = 0;
  private busy = false;
  private closed = false;
  ms: number | null = null;
  readonly eachMs: number[] = [];
  frame = 0;
  pending?: Promise<void>;

  constructor(private readonly device: GPUDevice, private readonly report = chipTimes) {}

  get available() { return !this.busy; }

  begin(passes: number) {
    this.passes = passes;
    this.together = Math.ceil(2 * passes / MOST_QUERIES);
    this.count = 2 * Math.ceil(passes / this.together);
    if (this.count <= this.held) return;
    this.release();
    this.held = this.count;
    const size = this.count * BigUint64Array.BYTES_PER_ELEMENT;
    this.query = this.device.createQuerySet({ type: 'timestamp', count: this.count });
    this.result = this.device.createBuffer({ label: 'Flat timestamps', size, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
    this.read = this.device.createBuffer({ label: 'Flat readback', size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  }

  forPass(index: number): GPURenderPassTimestampWrites | undefined {
    const { together, passes } = this, pair = 2 * Math.floor(index / together), first = index % together === 0, last = index % together === together - 1 || index === passes - 1;
    return first || last ? { querySet: this.query, ...first && { beginningOfPassWriteIndex: pair }, ...last && { endOfPassWriteIndex: pair + 1 } } : undefined;
  }

  resolve(encoder: GPUCommandEncoder) {
    encoder.resolveQuerySet(this.query, 0, this.count, this.result, 0);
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
      const { passes, together } = this;
      this.eachMs.length = passes;
      for (let i = 0; i < this.count; i += 2) {
        const passNs = times[i + 1]! - times[i]!;
        const from = i / 2 * together, to = Math.min(from + together, passes);
        this.eachMs.fill(Number(passNs) / 1e6 / (to - from), from, to);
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
    this.query?.destroy(); this.result?.destroy(); this.read?.destroy();
  }
  destroy() {
    this.closed = true;
    this.release();
  }
}

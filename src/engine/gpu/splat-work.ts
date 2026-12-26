import type { FrameContext } from './frame-graph';

export const SLOT_HEADER = 3;

export class SplatWork {
  private roots = 0;
  private suffix = 0;
  private points = 0;
  private emission?: readonly unknown[];
  private header = new Float32Array(SLOT_HEADER).fill(-1);
  private bounds?: GPUBuffer;
  private clearTo = 0;
  private weights = new Float32Array(0);
  private macroVersion = 0;
  version = 0;

  scene(queue: GPUQueue, buffer: GPUBuffer, bounds: GPUBuffer, roots: number, pool: number, rows: Uint32Array) {
    this.roots = roots;
    this.suffix = roots + pool;
    this.points = rows.length;
    this.bounds = bounds;
    if (rows.length) queue.writeBuffer(buffer, buffer.size - 4 * (SLOT_HEADER + rows.length), Float32Array.from(rows));
    this.forget();
  }

  forget() {
    this.emission = undefined;
    this.header.fill(-1);
    this.clearTo = this.suffix;
    this.version++;
  }

  allocate(slots: number) { this.weights = new Float32Array(slots); }

  upload(queue: GPUQueue, buffer: GPUBuffer, source: Float32Array, first: number, end: number) {
    for (let i = first; i < end;) {
      if (Object.is(this.weights[i], source[i])) { i++; continue; }
      const lo = i;
      do { i++; } while (i < end && !Object.is(this.weights[i], source[i]));
      queue.writeBuffer(buffer, lo * 4, source.buffer as ArrayBuffer, source.byteOffset + lo * 4, (i - lo) * 4);
      this.weights.set(source.subarray(lo, i), lo);
      if (lo < this.suffix) this.macroVersion++;
      this.version++;
    }
  }

  prepare(ctx: FrameContext, enc: GPUCommandEncoder, queue: GPUQueue, buffer: GPUBuffer, bounds: GPUBuffer,
    highWater: number, obs: Uint32Array, lut: string, reuse: boolean) {
    const slots = ctx.activeSlots;
    const end = Math.min(this.suffix, this.roots + highWater);
    if (slots) {
      if (this.bounds === bounds && end < this.clearTo) enc.clearBuffer(bounds, end * 16, (this.clearTo - end) * 16);
      this.bounds = bounds;
      this.clearTo = end;
    }
    const key = [ctx.b.dustVolume.dustEmit, bounds, ctx.b.cullCountPipe, lut, this.macroVersion, end,
      obs[27], obs[31], obs[36], obs[37], obs[38], obs[39], obs[62], obs[63], obs[71]];
    const cached = reuse && !ctx.lodDispatches.length && this.emission?.every((v, i) => v === key[i]);
    this.emission = reuse && slots ? key : undefined;
    const prefix = cached ? 0 : end;
    const tail = slots - this.suffix;
    ctx.scatterSlots = slots ? this.points + tail : 0;
    ctx.cullSlots = slots ? (prefix || this.points) + tail : 0;
    const h = this.header;
    if (slots && (h[0] !== prefix || h[1] !== this.points || h[2] !== this.suffix)) {
      h.set([prefix, this.points, this.suffix]);
      queue.writeBuffer(buffer, buffer.size - h.byteLength, h);
    }
  }
}

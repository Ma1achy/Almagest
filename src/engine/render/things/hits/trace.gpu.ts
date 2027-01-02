import type { SurfaceHitEncodeStep } from '../../picture/screen.gpu';

export type DrawnMarks = GPUTexture;
export type ViewRows = GPUBuffer;

const HIT_BYTES = 80, STEP_BYTES = 96, STEPS = 96;

interface TraceStep { readonly frame: number; readonly after: string; readonly buffer: number }
export interface TracedStep extends TraceStep { readonly distanceM: number; readonly flags: number; readonly tag: number; readonly mark?: number }

// source: OURS, what the hits hold at one pixel after every step of a laying and at the end of its frame, copied by the chip in the same line as the steps themselves
export class HitTrace {
  private steps: TraceStep[] = [];
  private store?: GPUBuffer;
  private frame = 0;
  private hits?: GPUBuffer;
  private readonly seen: WeakRef<GPUBuffer>[] = [];
  constructor(private readonly device: GPUDevice, private readonly at: readonly [number, number]) {}

  isAt(x: number, y: number) { return this.at[0] === x && this.at[1] === y; }
  begin() { this.frame++; }
  aside() { this.steps = this.steps.filter(({ frame }) => frame !== this.frame); }

  private numberOf(buffer: GPUBuffer) {
    const at = this.seen.findIndex(ref => ref.deref() === buffer);
    return at < 0 ? this.seen.push(new WeakRef(buffer)) - 1 : at;
  }

  note({ encoder, target: { buffer, width, height, kind } }: Pick<SurfaceHitEncodeStep, 'encoder' | 'target'>, after: string, marks?: DrawnMarks) {
    const [x, y] = this.at;
    if (kind === 'look' || x >= width || y >= height) return;
    this.hits = buffer;
    this.copy(encoder, buffer, (y * width + x) * HIT_BYTES, after, marks);
  }

  end(encoder: GPUCommandEncoder, hits: GPUBuffer | undefined, width: number) {
    if (hits && this.hits) this.copy(encoder, hits, (this.at[1] * width + this.at[0]) * HIT_BYTES, 'the frame');
  }

  private copy(encoder: GPUCommandEncoder, hits: GPUBuffer, from: number, after: string, marks?: DrawnMarks) {
    const store = this.store ??= this.device.createBuffer({ label: 'Hits, traced', size: STEP_BYTES * STEPS, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
    const slot = this.steps.length;
    if (slot === STEPS) {
      this.steps = [];
      this.copy(encoder, hits, from, after, marks);
      return;
    }
    encoder.copyBufferToBuffer(hits, from, store, slot * STEP_BYTES, HIT_BYTES);
    if (marks) encoder.copyTextureToBuffer({ texture: marks, origin: [...this.at] }, { buffer: store, offset: slot * STEP_BYTES + HIT_BYTES }, [1, 1]);
    this.steps.push({ frame: this.frame, after, buffer: this.numberOf(hits), ...marks && { mark: 0 } });
  }

  async read(): Promise<TracedStep[]> {
    const { store, steps, device } = this;
    if (!store) return [];
    const back = device.createBuffer({ label: 'Hits, read', size: store.size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), encoder = device.createCommandEncoder({ label: 'Hits, read' });
    encoder.copyBufferToBuffer(store, 0, back, 0, store.size);
    device.queue.submit([encoder.finish()]);
    await back.mapAsync(GPUMapMode.READ);
    const floats = new Float32Array(back.getMappedRange().slice(0)), words = new Uint32Array(floats.buffer);
    back.destroy();
    return steps.map((step, i) => {
      const at = i * STEP_BYTES / 4;
      return { ...step, distanceM: floats[at]!, flags: words[at + 7]!, tag: floats[at + 19]!, ...'mark' in step && { mark: floats[at + 23]! } };
    });
  }

  destroy() { this.store?.destroy(); }
}

import { attempt } from '../../../../core/result';
import { noteFault } from '../../../../core/workers/spawn';

export class StateWatch {
  private buffer?: GPUBuffer;
  private copied?: number;
  private reading = false;
  private open = true;

  constructor(private readonly device: GPUDevice, private readonly told: (run: number, state: Float32Array) => void, private readonly unread: () => void) {}

  get bytes(): number { return this.buffer?.size ?? 0; }

  collect(): void {
    const { copied: run, buffer } = this;
    this.copied = undefined;
    if (run === undefined || !buffer) return;
    this.reading = true;
    buffer.mapAsync(GPUMapMode.READ).then(() => {
      if (!this.open) return;
      const state = attempt(() => new Float32Array(buffer.getMappedRange().slice(0)), cause => ({ kind: 'unread', why: String(cause) } as const));
      buffer.unmap();
      this.reading = false;
      if (state.ok) this.told(run, state.value);
      else this.lose(state.error.why);
    }, cause => {
      this.reading = false;
      if (this.open) this.lose(String(cause));
    });
  }

  private lose(why: string): void {
    noteFault('The light meter could not be read. ' + why);
    this.unread();
  }

  copy(encoder: GPUCommandEncoder, state: GPUBuffer, run: number): void {
    if (this.reading) return;
    this.buffer ??= this.device.createBuffer({ label: 'Look meter reading', size: state.size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    encoder.copyBufferToBuffer(state, 0, this.buffer, 0, state.size);
    this.copied = run;
  }

  destroy(): void {
    this.open = false;
    this.buffer?.destroy();
  }
}

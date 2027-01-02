import type { GpuFrameBuffers, MeanPipes } from './pipes.gpu';
import { Looks, type LooksAsked } from './looks';
import { LOOK_PIXEL_BYTES, MEAN_PIXEL_BYTES, meanUniformWords, SHOWN_PIXEL_BYTES, STOOD_PIXEL_BYTES } from './words';
import { planRowDispatches, UNIFORM_ALIGN_BYTES, WORKGROUP_2D } from '../work-bounds';

type Laid = 'first' | 'again';

export class PixelMeans {
  readonly looks = new Looks();
  private laid?: Laid;
  private held: { size: string; buffers: { look?: GPUBuffer; means: GPUBuffer; shown: GPUBuffer; carried: GPUBuffer; stood: GPUBuffer; stoodBefore: GPUBuffer; uniform: GPUBuffer } } | undefined;
  private known = false;

  constructor(private readonly device: GPUDevice, private readonly pipes: MeanPipes) {}

  get bytes() { return Object.values(this.held?.buffers ?? {}).reduce((sum, { size }) => sum + size, 0); }

  private buffers(width: number, height: number) {
    const size = [width, height].join('x');
    if (this.held?.size === size) return this.held.buffers;
    this.destroy();
    const pixels = width * height, make = (label: string, bytes: number, usage: GPUBufferUsageFlags = GPUBufferUsage.STORAGE) => this.device.createBuffer({ label, size: bytes, usage: usage | GPUBufferUsage.COPY_DST });
    this.held = { size, buffers: {
      means: make('Mean in the pixels', pixels * MEAN_PIXEL_BYTES), shown: make('Picture without points', pixels * SHOWN_PIXEL_BYTES),
      stood: make('What stands in the pixels', pixels * STOOD_PIXEL_BYTES), stoodBefore: make('What stood in the pixels', pixels * STOOD_PIXEL_BYTES),
      carried: make('Picture carried on', pixels * SHOWN_PIXEL_BYTES), uniform: make('Mean uniform', planRowDispatches(width, height).length * UNIFORM_ALIGN_BYTES, GPUBufferUsage.UNIFORM),
    } };
    return this.held.buffers;
  }

  lookBuffer(width: number, height: number): GPUBuffer {
    const buffers = this.buffers(width, height);
    return buffers.look ??= this.device.createBuffer({ label: 'Further look at the solids', size: width * height * LOOK_PIXEL_BYTES, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  }

  lay(laid: Laid): void { this.laid = this.laid === 'first' ? 'first' : laid; }
  asks(asked: LooksAsked): boolean { return this.known && this.looks.asks(asked); }
  owes(asked: LooksAsked): boolean { return this.known && this.looks.owes(asked); }
  ended(): void { if (!this.laid) this.looks.forget(); }
  forget(): void { this.known = false; this.looks.forget(); }

  encode(encoder: GPUCommandEncoder, { width, height, picture, hits, meter, reproject }: GpuFrameBuffers, { anew, stands, round, whitePerRef, further }: { readonly anew: boolean; readonly stands: boolean; readonly round: number; readonly whitePerRef: number; readonly further: boolean }): void {
    const buffers = this.buffers(width, height), { device, pipes } = this, begins = this.laid === 'first' || anew || !this.known, takes = !begins && this.laid === 'again';
    if (begins) this.looks.begin(stands && this.known);
    else if (takes) this.looks.took(round);
    this.laid = undefined;
    const rows = planRowDispatches(width, height), words = new Uint32Array(rows.length * UNIFORM_ALIGN_BYTES / 4), across = Math.ceil(width / WORKGROUP_2D);
    rows.forEach((chunk, i) => words.set(meanUniformWords(width, height, chunk, { begins, takes, looks: this.looks.count, whitePerRef }), i * UNIFORM_ALIGN_BYTES / 4));
    device.queue.writeBuffer(buffers.uniform, 0, words);
    const group = (layout: GPUBindGroupLayout, uniform: GPUBuffer, entries: readonly (readonly [number, GPUBuffer])[]) => device.createBindGroup({ layout, entries: [
      { binding: 0, resource: { buffer: uniform, offset: 0, size: UNIFORM_ALIGN_BYTES } }, ...entries.map(([binding, buffer]) => ({ binding, resource: { buffer } })),
    ] });
    if (begins && !this.known) for (const unknown of [buffers.stood, buffers.carried]) encoder.clearBuffer(unknown);
    if (begins && this.known) [buffers.stood, buffers.stoodBefore] = [buffers.stoodBefore, buffers.stood];
    const pass = encoder.beginComputePass({ label: 'Mean in the pixels' });
    const run = (pipe: GPUComputePipeline, bound: GPUBindGroup) => {
      pass.setPipeline(pipe);
      rows.forEach(({ rowCount }, i) => { pass.setBindGroup(0, bound, [i * UNIFORM_ALIGN_BYTES]); pass.dispatchWorkgroups(across, Math.ceil(rowCount / WORKGROUP_2D), 1); });
    };
    if (begins && this.known) run(pipes.carry, group(pipes.layouts.carry, reproject, [[2, hits], [5, buffers.shown], [6, buffers.carried], [7, buffers.stoodBefore], [8, buffers.stood]]));
    const mean = group(pipes.layouts.mean, buffers.uniform, [[1, picture], [2, hits], [3, buffers.look ?? hits], [4, buffers.means], [5, buffers.shown], [6, buffers.carried], [7, meter], [8, buffers.stood]]);
    if (begins || takes) run(pipes.take, mean);
    run(pipes.keep, mean);
    run(pipes.show, mean);
    pass.end();
    this.known = true;
    if (!further) this.looks.forget();
  }

  destroy(): void {
    for (const buffer of Object.values(this.held?.buffers ?? {})) buffer.destroy();
    this.held = undefined;
    this.forget();
  }
}

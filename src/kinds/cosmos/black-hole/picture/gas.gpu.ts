import { attempt } from '../../../../core/result';
import { heard, noteFailure } from '../../../../core/workers/spawn';
import { computePipeline, type Compiled } from '../../../../engine/render/gpu/pipelines.gpu';
import type { CarriedHits } from '../../../../engine/render/light/carried/pass.gpu';
import type { CarriedView } from '../../../../engine/render/light/carried/view';
import gasWgsl from './gas.wgsl?raw';
import type { GasCells } from './sky-exposure';

export const gasCode = gasWgsl;
// source: OURS, the stars behind need the light of the gas and what it lets through, both even over some pixels: a hundredth of the bytes of the whole picture comes back
const CELL = 4, CELL_BYTES = 16;
type Kept = NonNullable<CarriedHits['kept']>;

export class GasReading {
  private pipe?: Compiled<GPUComputePipeline>;
  private opening = false;
  private cells?: GPUBuffer;
  private back?: GPUBuffer;
  private size?: GPUBuffer;
  private reading = false;
  private tried = '';
  private gone = false;
  last?: { readonly key: string; readonly view: CarriedView; readonly gas: GasCells };

  constructor(private readonly device: GPUDevice, private readonly wake: () => void) {}

  get waiting(): boolean { return this.reading || this.opening; }
  get bytes(): number { return [this.cells, this.back, this.size].reduce((sum, held) => sum + (held?.size ?? 0), 0); }
  get fault(): string | undefined { return this.pipe && !this.pipe.ok ? this.pipe.error.message : undefined; }

  private open(): void {
    if (this.opening || this.pipe) return;
    this.opening = true;
    const label = 'Hole gas cells', { device } = this;
    heard(computePipeline(device, label, { label, layout: 'auto', compute: { module: device.createShaderModule({ label, code: gasCode }), entryPoint: 'gasCells' } })
      .then(made => { this.pipe = made; }).finally(() => { this.opening = false; this.wake(); }), 'The pass that reads the gas of a black hole could not be made');
  }

  ask({ key, view, buffer }: Kept): void {
    this.open();
    if (!this.pipe?.ok || this.reading || this.gone || this.tried === key) return;
    this.tried = key;
    const { device, pipe: { value: pipe } } = this, width = Math.ceil(view.width / CELL), height = Math.ceil(view.height / CELL), bytes = width * height * CELL_BYTES;
    const ran = attempt(() => {
      const { STORAGE, COPY_SRC, COPY_DST, MAP_READ, UNIFORM } = GPUBufferUsage;
      if (this.cells?.size !== bytes) {
        this.cells?.destroy();
        this.back?.destroy();
        this.cells = device.createBuffer({ label: 'Hole gas cells', size: bytes, usage: STORAGE | COPY_SRC });
        this.back = device.createBuffer({ label: 'Hole gas cells read', size: bytes, usage: COPY_DST | MAP_READ });
      }
      this.size ??= device.createBuffer({ label: 'Hole gas size', size: 16, usage: UNIFORM | COPY_DST });
      device.queue.writeBuffer(this.size, 0, Uint32Array.of(view.width, view.height, CELL, width));
      const encoder = device.createCommandEncoder({ label: 'Hole gas cells' }), pass = encoder.beginComputePass({ label: 'Hole gas cells' });
      pass.setPipeline(pipe);
      pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [this.size, buffer, this.cells].map((held, binding) => ({ binding, resource: { buffer: held } })) }));
      pass.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8));
      pass.end();
      encoder.copyBufferToBuffer(this.cells, 0, this.back!, 0, bytes);
      device.queue.submit([encoder.finish()]);
      return this.back!;
    }, cause => ({ kind: 'gpu', cause } as const));
    if (!ran.ok) { noteFailure('The gas of a black hole could not be read', ran.error.cause); return; }
    this.reading = true;
    const back = ran.value;
    heard(back.mapAsync(GPUMapMode.READ, 0, bytes).then(() => {
      if (this.gone) return;
      const data = new Float32Array(back.getMappedRange(0, bytes).slice(0));
      back.unmap();
      this.last = { key, view, gas: { width, height, cell: CELL, data } };
    }).finally(() => { this.reading = false; this.wake(); }), 'The gas of a black hole could not be read back');
  }

  destroy(): void { this.gone = true; for (const held of [this.cells, this.back, this.size]) held?.destroy(); }
}

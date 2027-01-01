import { attempt, attemptAsync } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import { computePipeline, type Compiled } from '../../gpu/pipelines.gpu';
import { WORKGROUP_2D } from '../../picture/work-bounds';
import surfaceHit from '../../shaders/surface-hit.wgsl?raw';
import code from './count.wgsl?raw';

export const unshadedCode = surfaceHit + code;
const BYTES = 8;
export interface Unshaded { readonly pixels: number; readonly x: number; readonly y: number }

export class UnshadedGround {
  last: Unshaded = { pixels: 0, x: 0, y: 0 };
  behind = false;
  fault?: string;
  private pipeline?: Compiled<GPUComputePipeline>;
  private asked = false;
  private count?: GPUBuffer;
  private back?: GPUBuffer;
  private sentWide = 0;
  private mapping = false;
  constructor(private readonly device: GPUDevice) {}

  get bytes() { return (this.count?.size ?? 0) + (this.back?.size ?? 0); }

  private open() {
    if (this.asked) return;
    this.asked = true;
    const label = 'Unshaded ground', { device } = this;
    const module = attempt(() => device.createShaderModule({ label, code: unshadedCode }), cause => ({ kind: 'pipeline', label, message: 'Could not open ' + label, cause } as const));
    if (!module.ok) { this.fault = module.error.message; return; }
    heard(computePipeline(device, label, { label, layout: 'auto', compute: { module: module.value, entryPoint: 'countUnshaded' } }).then(made => {
      this.pipeline = made;
      if (!made.ok) this.fault = made.error.message;
    }), 'Compiling ' + label);
  }

  encode(encoder: GPUCommandEncoder, identity: GPUTextureView, hits: GPUBuffer, widthPx: number, heightPx: number) {
    this.open();
    if (!this.pipeline?.ok || this.sentWide) { this.behind = true; return; }
    this.behind = false;
    const { device } = this, pipeline = this.pipeline.value, { STORAGE, COPY_SRC, COPY_DST, MAP_READ } = GPUBufferUsage;
    const count = this.count ??= device.createBuffer({ label: 'Unshaded ground', size: BYTES, usage: STORAGE | COPY_SRC | COPY_DST });
    const back = this.back ??= device.createBuffer({ label: 'Unshaded ground back', size: BYTES, usage: MAP_READ | COPY_DST });
    device.queue.writeBuffer(count, 0, new Uint32Array(2));
    const pass = encoder.beginComputePass({ label: 'Unshaded ground' });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: identity }, { binding: 1, resource: { buffer: hits } }, { binding: 2, resource: { buffer: count } }] }));
    pass.dispatchWorkgroups(Math.ceil(widthPx / WORKGROUP_2D), Math.ceil(heightPx / WORKGROUP_2D));
    pass.end();
    encoder.copyBufferToBuffer(count, 0, back, 0, BYTES);
    this.sentWide = widthPx;
  }

  submitted(told: () => void) {
    const { back, sentWide: wide } = this;
    if (!back || !wide || this.mapping) return;
    this.mapping = true;
    heard(attemptAsync(async () => {
      await back.mapAsync(GPUMapMode.READ);
      const [pixels, after] = new Uint32Array(back.getMappedRange().slice(0));
      back.unmap();
      return { pixels: pixels!, x: pixels ? (after! - 1) % wide : 0, y: pixels ? Math.floor((after! - 1) / wide) : 0 };
    }, cause => ({ kind: 'chip', cause } as const)).then(read => {
      this.mapping = false;
      this.sentWide = 0;
      if (!read.ok) { this.fault = 'The count of unshaded ground did not come back. ' + String(read.error.cause); return; }
      const changed = read.value.pixels !== this.last.pixels;
      this.last = read.value;
      if (changed) told();
    }), 'Counting unshaded ground');
  }

  destroy() { this.count?.destroy(); this.back?.destroy(); }
}

/**
 * A first galaxy in the bubble it has cleared, over the finished picture: labelled view (early/first-gas-view.ts, first-gas.wgsl). Made in strips, a few a frame, then kept while the view stays.
 * Holds while it is on: the gas 32 MB, the light's reach 0.1 MB, the picture at half size 8 bytes a point (11 MB at 3024 x 1890).
 */
import { WEB } from '../../early/ask';
import { BUBBLE, BUBBLE_VIEW } from '../../early/first-gas-view';
import type { Jobs } from '../../engine/jobs';
import wgsl from '../../shaders/photometric/first-gas.wgsl?raw';
import { retire } from './retired';

const STRIP = 16, STRIPS = 4, PACE = 256;
export class FirstGas {
  private readonly module: GPUShaderModule; private readonly pipe: GPUComputePipeline; private readonly tones = new Map<GPUTextureFormat, GPURenderPipeline>();
  private readonly uniform: GPUBuffer; private readonly tone: GPUBuffer; private gas?: GPUBuffer; private front?: GPUBuffer; private picture?: GPUTexture; private row = 0;
  pending = false;
  constructor(private readonly device: GPUDevice) {
    this.module = device.createShaderModule({ label: 'first gas', code: wgsl });
    this.pipe = device.createComputePipeline({ label: 'first gas', layout: 'auto', compute: { module: this.module, entryPoint: 'cs_gas' } });
    this.uniform = device.createBuffer({ label: 'first gas: view', size: PACE * STRIPS, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); this.tone = device.createBuffer({ label: 'first gas: tone', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  }
  get held(): number { return (this.gas?.size ?? 0) + (this.front?.size ?? 0) + (this.picture ? 8 * this.picture.width * this.picture.height : 0); }
  destroy(): void { retire(this.device, this.gas, this.front, this.picture, this.uniform, this.tone); this.gas = this.front = undefined; this.picture = undefined; }
  update(jobs: Jobs, seed: number, width: number, height: number, whole: boolean): void {
    if (!this.gas) {
      const key = jobs.ask(WEB, 'bubble', { seed }, 100); jobs.begin(WEB);
      for (const d of jobs.take<{ gas: Float32Array<ArrayBuffer>; front: Float32Array<ArrayBuffer> }>(WEB, Infinity)) if (d.key === key) {
        const put = (label: string, v: Float32Array<ArrayBuffer>) => { const b = this.device.createBuffer({ label: `first gas: ${label}`, size: v.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); this.device.queue.writeBuffer(b, 0, v); return b; };
        this.gas = put('block', d.made.gas); this.front = put('front', d.made.front); this.row = 0;
      }
      this.pending = !jobs.hopeless(key);
      if (!this.gas) return;
    }
    const w = Math.ceil(width / 2), h = Math.ceil(height / 2), v = BUBBLE_VIEW;
    if (this.picture?.width !== w || this.picture.height !== h) { retire(this.device, this.picture); this.row = 0; this.picture = this.device.createTexture({ label: 'first gas: picture', size: [w, h], format: 'rgba16float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }); }
    const to = this.picture.createView();
    while (this.row < h) {
      for (let i = 0; i < STRIPS && this.row < h; i++, this.row += STRIP) {
        const f = Float32Array.of(...v.eye, v.steps, ...v.rows[0], w, ...v.rows[1], h, ...v.rows[2], v.tan, .5, .5, .5, BUBBLE.seed, ...BUBBLE.threads, v.far, v.soft, ...v.ionised, this.row, ...v.neutral, 0, ...v.rim, 0, ...v.dims, 0);
        this.device.queue.writeBuffer(this.uniform, i * PACE, f);
        const e = this.device.createCommandEncoder({ label: 'first gas' }), p = e.beginComputePass({ label: 'first gas' }); p.setPipeline(this.pipe);
        p.setBindGroup(0, this.device.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.uniform, offset: i * PACE, size: f.byteLength } }, { binding: 1, resource: { buffer: this.gas } }, { binding: 2, resource: { buffer: this.front! } }, { binding: 3, resource: to }] }));
        p.dispatchWorkgroups(Math.ceil(w / 8), STRIP / 8); p.end(); this.device.queue.submit([e.finish()]);
      }
      if (!whole) break;
    }
    this.pending = this.row < h;
  }
  encode(enc: GPUCommandEncoder, target: GPUTextureView, format: GPUTextureFormat, width: number, height: number): void {
    if (!this.picture || this.pending) return;
    let pipe = this.tones.get(format);
    if (!pipe) this.tones.set(format, pipe = this.device.createRenderPipeline({ label: 'first gas tone', layout: 'auto', vertex: { module: this.module, entryPoint: 'vs_full' }, fragment: { module: this.module, entryPoint: 'fs_gas', targets: [{ format }] } }));
    // The exposure of the old picture: its brightest three in a hundred at .5. The view never changes, so neither does it.
    this.device.queue.writeBuffer(this.tone, 0, Float32Array.of(width, height, BUBBLE_VIEW.exposure, 0));
    const p = enc.beginRenderPass({ label: 'first gas tone', colorAttachments: [{ view: target, loadOp: 'load', storeOp: 'store' }] }); p.setPipeline(pipe);
    p.setBindGroup(1, this.device.createBindGroup({ layout: pipe.getBindGroupLayout(1), entries: [{ binding: 0, resource: this.picture.createView() }, { binding: 1, resource: { buffer: this.tone } }] })); p.draw(3); p.end();
  }
}

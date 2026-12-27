import { Pipes, compute } from '../pipes.gpu';
import { thingsShader, SQUARE } from './shader';

export class ThingsPart {
  readonly pipes: Pipes<{ find: GPUComputePipeline }>; private last?: GPUTexture; private group?: GPUBindGroup; private x = 0; private y = 0; buffer?: GPUBuffer;
  constructor(private readonly device: GPUDevice, private readonly uniform: GPUBuffer) { this.pipes = new Pipes({ find: compute(device, device.createShaderModule({ code: thingsShader(), label: 'drawn things' }), 'drawn things', 'find') }); }
  get count() { return this.x * this.y; }
  encode(enc: GPUCommandEncoder, seen: GPUTexture, unitPx: number): GPUBuffer {
    const across = (n: number) => Math.ceil(Math.fround(n / Math.fround(SQUARE * unitPx))), x = across(seen.width), y = across(seen.height);
    if (this.last !== seen || x !== this.x || y !== this.y) { this.last = seen; this.x = x; this.y = y; this.buffer?.destroy(); this.buffer = this.device.createBuffer({ label: 'drawn things', size: 48 * (x + 1) * (y + 1), usage: GPUBufferUsage.STORAGE }); this.group = this.device.createBindGroup({ layout: this.pipes.all.find.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.uniform } }, { binding: 1, resource: seen.createView() }, { binding: 16, resource: { buffer: this.buffer } }] }); }
    const c = enc.beginComputePass({ label: 'drawn things' }); c.setPipeline(this.pipes.all.find); c.setBindGroup(0, this.group!); c.dispatchWorkgroups(Math.ceil(x / 8), Math.ceil(y / 8)); c.end(); return this.buffer!;
  }
  destroy() { this.buffer?.destroy(); this.last = undefined; }
}

/** Watercolour on the card: the finished picture is softened twice, its darkness is hung with noise on the scene, then layers are laid (wash.wgsl). */
import common from '../../shaders/photometric/drawn/common.wgsl?raw';
import washWgsl from '../../shaders/photometric/drawn/wash.wgsl?raw';
import { resolveWgslModule } from '../gpu/wgsl-modules';
import { unit } from './chance';
import { run, type Pass, type Softener } from './key';

export const washShader = () => resolveWgslModule('wash.wgsl', { 'common.wgsl': common, 'wash.wgsl': washWgsl });
/** Pixels at 560 lines: how far light is softened before its edge is drawn, and how far colours run into each other. */
export const SOFT = 3, RUN = 22;
const LATTICE = 32;

export class WashPart {
  private readonly module: GPUShaderModule; private readonly dark: GPUComputePipeline; private readonly lattice: GPUTexture; private readonly linear: GPUSampler;
  private laid?: { format: GPUTextureFormat; pipe: GPURenderPipeline }; private last?: GPUTexture; private lines?: GPUTexture; private made: (GPUTexture | GPUBuffer)[] = []; private passes: Pass[] = []; private group?: GPUBindGroup; private soft?: GPUTexture; private wide?: GPUTexture; private darkness?: GPUBuffer;
  constructor(private readonly device: GPUDevice, private readonly uniform: GPUBuffer, private readonly paper: GPUTexture, private readonly softener: Softener) {
    const module = this.module = device.createShaderModule({ code: washShader(), label: 'drawn wash' }), pipe = (entryPoint: string) => device.createComputePipeline({ label: 'wash ' + entryPoint, layout: 'auto', compute: { module, entryPoint } }); this.dark = pipe('darkness');
    this.linear = device.createSampler({ minFilter: 'linear', magFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' });
    const n = LATTICE, a = new Uint8Array(4 * n ** 3); for (let i = 0; i < a.length; i++) a[i] = Math.floor(256 * unit(i, 7)); this.lattice = device.createTexture({ label: 'wash lattice', size: [n, n, n], dimension: '3d', format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }); device.queue.writeTexture({ texture: this.lattice }, a, { bytesPerRow: 4 * n, rowsPerImage: n }, [n, n, n]);
  }
  private prepare(seen: GPUTexture) {
    for (const m of this.made) m.destroy(); this.made = []; this.passes = []; this.group = undefined; this.last = seen; const d = this.device, W = seen.width, H = seen.height, view = (t: GPUTexture) => t.createView();
    this.soft = this.softener.soft(seen, 'wash soft', 2, SOFT, this.passes, this.made); this.wide = this.softener.soft(seen, 'wash run', 4, RUN, this.passes, this.made);
    this.darkness = d.createBuffer({ label: 'wash darkness', size: 8 * W * H, usage: GPUBufferUsage.STORAGE }); this.made.push(this.darkness);
    this.passes.push({ pipe: this.dark, x: Math.ceil(W / 8), y: Math.ceil(H / 8), group: d.createBindGroup({ layout: this.dark.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.uniform } }, { binding: 4, resource: view(this.soft) }, { binding: 6, resource: { buffer: this.darkness } }, { binding: 11, resource: this.linear }] }) });
  }
  /** `lines`: pencil lines already drawn; used when the uniform asks for them. */
  encode(enc: GPUCommandEncoder, seen: GPUTexture, lines: GPUTexture, target: GPUTextureView, format: GPUTextureFormat) {
    const d = this.device; if (this.laid?.format !== format) { this.laid = { format, pipe: d.createRenderPipeline({ label: 'wash', layout: 'auto', vertex: { module: this.module, entryPoint: 'vs_wash' }, fragment: { module: this.module, entryPoint: 'fs_wash', targets: [{ format }] } }) }; this.group = undefined; }
    if (this.last !== seen) this.prepare(seen); if (this.lines !== lines) { this.lines = lines; this.group = undefined; }
    this.group ??= d.createBindGroup({ layout: this.laid.pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.uniform } }, { binding: 1, resource: seen.createView() }, { binding: 4, resource: this.soft!.createView() }, { binding: 5, resource: this.wide!.createView() }, { binding: 7, resource: { buffer: this.darkness! } }, { binding: 8, resource: this.paper.createView() }, { binding: 9, resource: this.lattice.createView() }, { binding: 10, resource: lines.createView() }, { binding: 11, resource: this.linear }] });
    run(enc, 'wash softening', this.passes);
    const r = enc.beginRenderPass({ label: 'wash', colorAttachments: [{ view: target, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] }); r.setPipeline(this.laid.pipe); r.setBindGroup(0, this.group); r.draw(3); r.end();
  }
  destroy() { for (const m of this.made) m.destroy(); this.lattice.destroy(); }
}

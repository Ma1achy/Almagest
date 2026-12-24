/** Watercolour on the card: the finished picture is softened twice, its darkness is hung with noise on the scene, then layers are laid (wash.wgsl). */
import common from '../../shaders/photometric/drawn/common.wgsl?raw';
import wet from '../../shaders/photometric/drawn/wet.wgsl?raw';
import washWgsl from '../../shaders/photometric/drawn/wash.wgsl?raw';
import { resolveWgslModule } from '../gpu/wgsl-modules';
import { unit } from './chance';
import { Pipes, compute, sheet } from './pipes';
import { run, type Pass, type Softener } from './key';

export const washShader = () => resolveWgslModule('wash.wgsl', { 'common.wgsl': common, 'wet.wgsl': wet, 'wash.wgsl': washWgsl });
/** Pixels at 560 lines: how far light is softened before its edge is drawn, and how far colours run into each other. */
export const SOFT = 3, RUN = 22;
const LATTICE = 32;

/** Four smooth random fields in a small cube, for grain and blooms. */
export function lattice(device: GPUDevice): GPUTexture {
  const n = LATTICE, a = new Uint8Array(4 * n ** 3); for (let i = 0; i < a.length; i++) a[i] = Math.floor(256 * unit(i, 7)); const cube = device.createTexture({ label: 'wash lattice', size: [n, n, n], dimension: '3d', format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }); device.queue.writeTexture({ texture: cube }, a, { bytesPerRow: 4 * n, rowsPerImage: n }, [n, n, n]); return cube;
}

export class WashPart {
  readonly pipes: Pipes<{ dark: GPUComputePipeline; laid: GPURenderPipeline }>; private readonly linear: GPUSampler;
  private last?: GPUTexture; private made: (GPUTexture | GPUBuffer)[] = []; private passes: Pass[] = []; private group?: GPUBindGroup; private soft?: GPUTexture; private wide?: GPUTexture; private darkness?: GPUBuffer;
  constructor(private readonly device: GPUDevice, private readonly uniform: GPUBuffer, private readonly paper: GPUTexture, private readonly lattice: GPUTexture, private readonly softener: Softener, format: GPUTextureFormat) {
    const module = device.createShaderModule({ code: washShader(), label: 'drawn wash' }); this.pipes = new Pipes({ dark: compute(device, module, 'wash darkness', 'darkness'), laid: sheet(device, module, 'wash', 'vs_wash', 'fs_wash', format) });
    this.linear = device.createSampler({ minFilter: 'linear', magFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' });
  }
  private prepare(seen: GPUTexture) {
    for (const m of this.made) m.destroy(); this.made = []; this.passes = []; this.group = undefined; this.last = seen; const d = this.device, W = seen.width, H = seen.height, view = (t: GPUTexture) => t.createView();
    this.soft = this.softener.soft(seen, 'wash soft', 2, SOFT, this.passes, this.made); this.wide = this.softener.soft(seen, 'wash run', 4, RUN, this.passes, this.made);
    this.darkness = d.createBuffer({ label: 'wash darkness', size: 8 * W * H, usage: GPUBufferUsage.STORAGE }); this.made.push(this.darkness);
    this.passes.push({ pipe: this.pipes.all.dark, x: Math.ceil(W / 8), y: Math.ceil(H / 8), group: d.createBindGroup({ layout: this.pipes.all.dark.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.uniform } }, { binding: 4, resource: view(this.soft) }, { binding: 6, resource: { buffer: this.darkness } }, { binding: 11, resource: this.linear }] }) });
  }
  encode(enc: GPUCommandEncoder, seen: GPUTexture, target: GPUTextureView, between?: () => void) {
    const d = this.device, { laid } = this.pipes.all;
    if (this.last !== seen) this.prepare(seen);
    this.group ??= d.createBindGroup({ layout: laid.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.uniform } }, { binding: 1, resource: seen.createView() }, { binding: 4, resource: this.soft!.createView() }, { binding: 5, resource: this.wide!.createView() }, { binding: 7, resource: { buffer: this.darkness! } }, { binding: 8, resource: this.paper.createView() }, { binding: 9, resource: this.lattice.createView() }, { binding: 11, resource: this.linear }] });
    run(enc, 'wash softening', this.passes); between?.();
    const r = enc.beginRenderPass({ label: 'wash', colorAttachments: [{ view: target, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] }); r.setPipeline(laid); r.setBindGroup(0, this.group); r.draw(3); r.end();
  }
  destroy() { for (const m of this.made) m.destroy(); }
}

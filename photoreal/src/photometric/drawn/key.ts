/** The picture made ready for paint: softened copies, and the key (key.wgsl). Shared by oil and the washes, and made anew when the picture changes its size. */
import keyWgsl from '../../shaders/photometric/drawn/key.wgsl?raw';
import { resolveWgslModule } from '../gpu/wgsl-modules';

export const keyShader = () => resolveWgslModule('key.wgsl', { 'key.wgsl': keyWgsl });
/** Pixels at 560 lines: an arm's own light, and its surroundings. */
export const NEAR = 3, AROUND = 14;
interface Pass { pipe: GPUComputePipeline; group: GPUBindGroup; x: number; y: number }

export class Softener {
  readonly module: GPUShaderModule; private readonly shrink: GPUComputePipeline; private readonly blur: GPUComputePipeline;
  constructor(private readonly device: GPUDevice) { this.module = device.createShaderModule({ code: keyShader(), label: 'drawn key' }); const pipe = (entryPoint: string) => device.createComputePipeline({ label: 'key ' + entryPoint, layout: 'auto', compute: { module: this.module, entryPoint } }); this.shrink = pipe('shrink'); this.blur = pipe('blur'); }
  /** The picture at one part in `by`, softened twice over `pixels` of 560 lines. What it makes is added to `made`. */
  soft(seen: GPUTexture, label: string, by: number, pixels: number, passes: Pass[], made: (GPUTexture | GPUBuffer)[]): GPUTexture {
    const d = this.device, W = seen.width, H = seen.height, reach = Math.max(1, Math.round(pixels * Math.min(W, H) / 560 / by)), steps = d.createBuffer({ label: label + ' steps', size: 768, usage: GPUBufferUsage.UNIFORM, mappedAtCreation: true }), all = steps.getMappedRange(); [[0, 0, 0, by], [1, 0, reach, 1], [0, 1, reach, 1]].forEach((s, k) => new Int32Array(all, 256 * k, 4).set(s)); steps.unmap(); made.push(steps);
    const [a, b] = ['', ' back'].map(n => { const t = d.createTexture({ label: label + n, size: [Math.ceil(W / by), Math.ceil(H / by)], format: 'rgba16float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }); made.push(t); return t; }) as [GPUTexture, GPUTexture];
    const add = (pipe: GPUComputePipeline, from: GPUTexture, to: GPUTexture, k: number) => passes.push({ pipe, x: Math.ceil(to.width / 8), y: Math.ceil(to.height / 8), group: d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 1, resource: from.createView() }, { binding: 2, resource: to.createView() }, { binding: 3, resource: { buffer: steps, offset: 256 * k, size: 16 } }] }) }); add(this.shrink, seen, a, 0); for (let i = 0; i < 2; i++) { add(this.blur, a, b, 1); add(this.blur, b, a, 2); } return a;
  }
}
export const run = (enc: GPUCommandEncoder, label: string, passes: readonly Pass[]) => { const c = enc.beginComputePass({ label }); for (const p of passes) { c.setPipeline(p.pipe); c.setBindGroup(0, p.group); c.dispatchWorkgroups(p.x, p.y); } c.end(); };
export type { Pass };

export class KeyPart {
  private readonly pipe: GPUComputePipeline; private readonly linear: GPUSampler; private made: (GPUTexture | GPUBuffer)[] = []; private passes: Pass[] = []; private last?: GPUTexture; private out?: GPUTexture; /** The plain picture softened: a little, at half its size, and over an arm's surroundings, at a quarter. */ near?: GPUTexture; around?: GPUTexture;
  constructor(private readonly device: GPUDevice, private readonly softener: Softener) { this.pipe = device.createComputePipeline({ label: 'key', layout: 'auto', compute: { module: softener.module, entryPoint: 'key' } }); this.linear = device.createSampler({ minFilter: 'linear', magFilter: 'linear' }); }
  /** Where the keyed picture will be: the same texture until the picture changes its size. */
  encode(enc: GPUCommandEncoder, seen: GPUTexture): GPUTexture {
    if (this.last !== seen) { this.destroy(); this.last = seen; const near = this.near = this.softener.soft(seen, 'key near', 2, NEAR, this.passes, this.made), far = this.around = this.softener.soft(seen, 'key around', 4, AROUND, this.passes, this.made), out = this.out = this.device.createTexture({ label: 'drawn key', size: [seen.width, seen.height], format: 'rgba16float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }); this.made.push(out);
      this.passes.push({ pipe: this.pipe, x: Math.ceil(out.width / 8), y: Math.ceil(out.height / 8), group: this.device.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: [[1, seen], [2, out], [4, near], [5, far]].map(([binding, t]) => ({ binding: binding as number, resource: (t as GPUTexture).createView() } as GPUBindGroupEntry)).concat({ binding: 6, resource: this.linear }) }) }); }
    run(enc, 'drawn key', this.passes); return this.out!;
  }
  destroy() { for (const m of this.made) m.destroy(); this.made = []; this.passes = []; this.last = undefined; }
}

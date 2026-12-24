/**
 * Broken colour in oil, on the card. Strokes are records in space, made once; the picture only gives their colour and how many are kept. Four coats: broad thin
 * stains, strokes where form turns, small ones on the subject, few thick lights. Numbers from the study (docs/drawn-modes.md, 6.3).
 */
import common from '../../shaders/photometric/drawn/common.wgsl?raw';
import oilWgsl from '../../shaders/photometric/drawn/oil.wgsl?raw';
import { resolveWgslModule } from '../gpu/wgsl-modules';
import type { Anchors } from './anchors';
import { name, noise3, unit } from './chance';

export const COATS = [{ long: 58, wide: 18, times: 2.6 }, { long: 27, wide: 8, times: 1.35 }, { long: 14, wide: 4.4, times: .7 }, { long: 18, wide: 5.6, times: .3 }] as const;
export const oilShader = () => resolveWgslModule('oil.wgsl', { 'common.wgsl': common, 'oil.wgsl': oilWgsl });
/** Words a record: place 3, rank (or minus how much has grown, for a seat that knows); way it runs 3, size; number, bits (0-1 coat, 2: a direction in the sky, not a place), 2 free. */
export const WORDS = 12, SKY = 90000;
export const coatOf = (id: number) => Math.min(3, Math.floor(unit(id, 30) * 4));

/**
 * The galaxy's strokes run with the turning disc, a little inwards; the sky's run level round the galaxy's pole, swayed. Coat by coat, and in each coat by number, so
 * that who lies on whom never changes. Takes some 0.2 s for 250 000: for a worker.
 */
export function oilRecords(a: Anchors, seed: number, sky = SKY): Float32Array<ArrayBuffer> {
  const n = a.n + sky, key = new Float64Array(n), ids = new Uint32Array(n), order = new Uint32Array(n), f = new Float32Array(new ArrayBuffer(4 * WORDS * Math.max(1, n))), u = new Uint32Array(f.buffer);
  for (let i = 0; i < n; i++) { const id = ids[i] = i < a.n ? a.id[i]! : name(seed, 51, i - a.n); order[i] = i; key[i] = 4 * coatOf(id) + (i < a.n ? 2 : 0) + unit(id, 31); } order.sort((p, q) => key[p]! - key[q]! || p - q);
  for (let k = 0; k < n; k++) { const i = order[k]!, o = WORDS * k, id = ids[i]!, coat = coatOf(id); u[o + 8] = id; u[o + 9] = coat | (i < a.n ? 0 : 4);
    if (i < a.n) { const x = a.x[i]!, y = a.y[i]!, r = Math.hypot(x, y) + 1e-3; f.set([x, y, a.z[i]!, a.rank[i]!, (-y - .24 * x) / r, (x - .24 * y) / r, 0, a.big[i] ? .8 : 1], o); continue; }
    const z = 2 * unit(id, 1) - 1, t = 6.283185 * unit(id, 2), q = Math.sqrt(1 - z * z), x = q * Math.cos(t), y = q * Math.sin(t), sway = .55 * noise3(41, x * 5, y * 5, z * 5), c = Math.cos(sway), s = Math.sin(sway); f.set([x, y, z, unit(id, 3), -Math.sin(t) * c - z * Math.cos(t) * s, Math.cos(t) * c - z * Math.sin(t) * s, q * s, 1.15], o); }
  return f;
}

export class OilPart {
  private readonly pipes: Record<'tones' | 'offered' | 'cutoff', GPUComputePipeline>; private readonly dab: GPURenderPipeline; private readonly module: GPUShaderModule; private lit?: { format: GPUTextureFormat; pipe: GPURenderPipeline };
  private records?: GPUBuffer; private count = 0; private paint?: GPUTexture; private high?: GPUTexture; private cells: GPUBuffer[] = []; private groups?: { cells: GPUBindGroup[]; dab: GPUBindGroup; lit: GPUBindGroup }; private last?: GPUTexture;
  constructor(private readonly device: GPUDevice, private readonly uniform: GPUBuffer) {
    const module = this.module = device.createShaderModule({ code: oilShader(), label: 'drawn oil' }), pipe = (entryPoint: string) => device.createComputePipeline({ label: 'oil ' + entryPoint, layout: 'auto', compute: { module, entryPoint } }), over: GPUBlendState = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };
    this.pipes = { tones: pipe('tones'), offered: pipe('offered'), cutoff: pipe('cutoff') };
    this.dab = device.createRenderPipeline({ label: 'oil dabs', layout: 'auto', vertex: { module, entryPoint: 'vs_dab' }, fragment: { module, entryPoint: 'fs_dab', targets: [{ format: 'rgba16float', blend: over }, { format: 'r16float', blend: over }] }, primitive: { topology: 'triangle-strip' } });
  }
  take(f: Float32Array<ArrayBuffer>) { this.records?.destroy(); this.records = this.device.createBuffer({ label: 'oil records', size: f.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); this.device.queue.writeBuffer(this.records, 0, f); this.count = f.length / WORDS; this.groups = undefined; }
  get ready() { return !!this.records; }
  encode(enc: GPUCommandEncoder, seen: GPUTexture, target: GPUTextureView, format: GPUTextureFormat, nx: number, ny: number) {
    const d = this.device; if (this.lit?.format !== format) { this.lit = { format, pipe: d.createRenderPipeline({ label: 'oil light', layout: 'auto', vertex: { module: this.module, entryPoint: 'vs_page' }, fragment: { module: this.module, entryPoint: 'fs_page', targets: [{ format }] } }) }; this.groups = undefined; }
    if (this.last !== seen) { this.last = seen; this.paint?.destroy(); this.high?.destroy(); for (const c of this.cells) c.destroy(); const tex = (label: string, f: GPUTextureFormat) => d.createTexture({ label, size: [seen.width, seen.height], format: f, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }); this.paint = tex('oil paint', 'rgba16float'); this.high = tex('oil height', 'r16float'); this.cells = [32, 16, 16].map((b, i) => d.createBuffer({ label: 'oil cells ' + i, size: b * nx * ny, usage: GPUBufferUsage.STORAGE })); this.groups = undefined; }
    if (!this.groups) { const b = (binding: number, buffer: GPUBuffer) => ({ binding, resource: { buffer } }), t = (binding: number, x: GPUTexture) => ({ binding, resource: x.createView() }), g = (p: GPUComputePipeline | GPURenderPipeline, entries: GPUBindGroupEntry[]) => d.createBindGroup({ layout: p.getBindGroupLayout(0), entries }), u = b(0, this.uniform), [tone, have, cut] = this.cells as [GPUBuffer, GPUBuffer, GPUBuffer];
      this.groups = { cells: [g(this.pipes.tones, [u, t(1, seen), b(3, tone), b(4, have)]), g(this.pipes.offered, [u, b(2, this.records!), b(4, have)]), g(this.pipes.cutoff, [u, b(3, tone), b(4, have), b(5, cut)])], dab: g(this.dab, [u, t(1, seen), b(2, this.records!), b(6, tone), b(7, cut)]), lit: g(this.lit.pipe, [u, b(6, tone), t(8, this.paint!), t(9, this.high!)]) }; }
    const c = enc.beginComputePass({ label: 'oil cells' }); [this.pipes.tones, this.pipes.offered, this.pipes.cutoff].forEach((p, i) => { c.setPipeline(p); c.setBindGroup(0, this.groups!.cells[i]!); if (i === 1) c.dispatchWorkgroups(Math.ceil(this.count / 64)); else c.dispatchWorkgroups(Math.ceil(nx / 8), Math.ceil(ny / 8)); }); c.end();
    const m = enc.beginRenderPass({ label: 'oil dabs', colorAttachments: [{ view: this.paint!.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }, { view: this.high!.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] }); m.setPipeline(this.dab); m.setBindGroup(0, this.groups.dab); m.draw(4, this.count); m.end();
    const p = enc.beginRenderPass({ label: 'oil light', colorAttachments: [{ view: target, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] }); p.setPipeline(this.lit.pipe); p.setBindGroup(0, this.groups.lit); p.draw(3); p.end();
  }
  destroy() { for (const r of [this.records, this.paint, this.high, ...this.cells]) r?.destroy(); }
}

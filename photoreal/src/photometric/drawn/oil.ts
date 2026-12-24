/**
 * Broken colour in oil, on the card. Strokes are records in space, made once; the picture only gives their colour and how many are kept. Four coats: broad thin
 * stains, strokes where form turns, small ones on the subject, few thick lights. Numbers from the study (docs/drawn-modes.md, 6.3).
 */
import common from '../../shaders/photometric/drawn/common.wgsl?raw';
import oilWgsl from '../../shaders/photometric/drawn/oil.wgsl?raw';
import { resolveWgslModule } from '../gpu/wgsl-modules';
import type { Anchors } from './anchors';
import { noise3, unit } from './chance';
import { seated, type SeatSkin } from './seated';

export const COATS = [{ long: 58, wide: 18, times: 2.6 }, { long: 27, wide: 8, times: 1.35 }, { long: 14, wide: 4.4, times: .7 }, { long: 18, wide: 5.6, times: .3 }] as const;
export const oilShader = () => resolveWgslModule('oil.wgsl', { 'common.wgsl': common, 'oil.wgsl': oilWgsl });
/** Words a record: place 3, rank (or minus how much has grown, for a seat that knows); way it runs 3, size; number, bits (0-1 coat, 2: a direction in the sky, not a place), 2 free. */
export const WORDS = 12;
/** Share of the ranks that is counted on the page: any first part of them lies evenly, so a third tells the whole. */
export const COUNTED = .35;
export interface OilRecords { data: Float32Array<ArrayBuffer>; /** Where each coat begins, and how many it has. */ start: number[]; count: number[] }
export const coatOf = (id: number) => Math.min(3, Math.floor(unit(id, 30) * 4));

/**
 * The galaxy's strokes run with the turning disc, a little inwards. Coat by coat, and in each coat by rank: who
 * lies on whom never changes, and a new stroke comes on top of the old ones. For a worker: some 0.1 s for 160 000.
 */
export function oilRecords(a: Anchors): OilRecords {
  const n = a.n, key = new Float64Array(n), order = new Uint32Array(n), data = new Float32Array(new ArrayBuffer(4 * WORDS * Math.max(1, n))), u = new Uint32Array(data.buffer), count = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) { const c = coatOf(a.id[i]!); order[i] = i; key[i] = 2 * c + a.rank[i]!; count[c]!++; } order.sort((p, q) => key[p]! - key[q]! || p - q);
  for (let k = 0; k < n; k++) { const i = order[k]!, o = WORDS * k, x = a.x[i]!, y = a.y[i]!, r = Math.hypot(x, y) + 1e-3; data.set([x, y, a.z[i]!, a.rank[i]!, (-y - .24 * x) / r, (x - .24 * y) / r, 0, a.big[i] ? .8 : 1], o); u[o + 8] = a.id[i]!; u[o + 9] = coatOf(a.id[i]!); }
  return { data, count, start: [0, count[0]!, count[0]! + count[1]!, count[0]! + count[1]! + count[2]!] };
}

/** The sky as a ball seen from inside, by its six faces. */
const FACES = [0, 1, 2, 3, 4, 5].map(k => ({ u: 4 * k - 1, v: -1, size: 2, id: 9000 + k })), INSIDE: SeatSkin = { roots: FACES, scale: .72, nearest: .98, normal: p => [-p[0], -p[1], -p[2]], place: (u, v) => { const k = Math.floor((u + 1) / 4), U = u - 4 * k, q = [[1, U, v], [-1, v, U], [v, 1, U], [U, -1, v], [U, v, 1], [v, U, -1]][k] ?? [0, 0, 1], l = Math.hypot(...q); return [q[0]! / l, q[1]! / l, q[2]! / l]; } };
/** Strokes of the sky for this view only: two thin coats that follow a slow swirl. `rows`: the camera's turn, three rows of three. */
export function skyRecords(rows: ArrayLike<number>, focal: number, cx: number, cy: number, w: number, h: number, unitPx: number): OilRecords {
  const f: number[] = [], bits: number[] = [], start = [0, 0, 0, 0], count = [0, 0, 0, 0], deep = Math.max(0, Math.log2(focal / (2.9 * h))), low = Math.floor(deep), part = deep - low, swing = (x: number, y: number, z: number) => { const at = (k: number) => { const f = 5 * 2 ** k; return noise3(41, x * f, y * f, z * f); }; return at(low) * (1 - part) + at(low + 1) * part; }, /* the sway keeps its size on the page however narrow the view */ see = (p: readonly [number, number, number]) => { const at = (k: number) => rows[k]! * p[0] + rows[k + 1]! * p[1] + rows[k + 2]! * p[2], z = -at(6), s = focal / (Math.abs(z) < 1e-6 ? 1e-6 : z); return [cx + at(0) * s, cy + at(3) * s, z, 1] as const; };
  for (const coat of [0, 1]) { start[coat] = bits.length / 2; const c = COATS[coat]!, size = 1.15; seated({ w, h, focal, eye: [0, 0, 0], see }, INSIDE, coat, c.times * (coat ? .3 : 1) / (c.long * c.wide * .8 * (unitPx * size) ** 2), s => {
      const [x, y, z] = s.at, q = Math.hypot(x, y) || 1, sway = 2.6 * swing(x, y, z), a = Math.cos(sway), b = Math.sin(sway); f.push(x, y, z, -s.grown, -y / q * a - z * x / q * b, x / q * a - z * y / q * b, q * b, size, 0, 0, 0, 0); bits.push(s.id, coat | 4); }, () => 1, 1); count[coat] = bits.length / 2 - start[coat]!; }
  const data = Float32Array.from(f), u = new Uint32Array(data.buffer); for (let i = 0; i < bits.length; i += 2) { u[6 * i + 8] = bits[i]!; u[6 * i + 9] = bits[i + 1]!; } return { data, start, count };
}

export class OilPart {
  private readonly pipes: Record<'tones' | 'offered' | 'cutoff' | 'keep' | 'sum' | 'write_list' | 'find', GPUComputePipeline>; private readonly dab: GPURenderPipeline; private readonly thing: GPURenderPipeline; private readonly module: GPUShaderModule; private lit?: { format: GPUTextureFormat; pipe: GPURenderPipeline };
  private readonly parts: GPUBuffer; private readonly args: GPUBuffer; private blocks?: GPUBuffer; private list?: GPUBuffer; private things?: GPUBuffer; private records?: GPUBuffer; private sky?: GPUBuffer; private of?: OilRecords; private paint?: GPUTexture; private high?: GPUTexture; private cells: GPUBuffer[] = []; private groups?: { cells: GPUBindGroup[]; dab: GPUBindGroup[]; thing: GPUBindGroup; lit: GPUBindGroup }; private last?: GPUTexture;
  /** Of the last frame: records of the galaxy, strokes of the sky, squares looked through for far things. What was painted of the first stands in `args`. */
  asked = { records: 0, sky: 0, squares: 0 };
  constructor(private readonly device: GPUDevice, private readonly uniform: GPUBuffer) {
    const module = this.module = device.createShaderModule({ code: oilShader(), label: 'drawn oil' }), pipe = (entryPoint: string) => device.createComputePipeline({ label: 'oil ' + entryPoint, layout: 'auto', compute: { module, entryPoint } }), over: GPUBlendState = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } }, U = GPUBufferUsage;
    this.pipes = { tones: pipe('tones'), offered: pipe('offered'), cutoff: pipe('cutoff'), keep: pipe('keep'), sum: pipe('sum'), write_list: pipe('write_list'), find: pipe('find') };
    const paint = (label: string, entryPoint: string) => device.createRenderPipeline({ label, layout: 'auto', vertex: { module, entryPoint }, fragment: { module, entryPoint: 'fs_dab', targets: [{ format: 'rgba16float', blend: over }, { format: 'r16float', blend: over }] }, primitive: { topology: 'triangle-strip' } }); this.dab = paint('oil dabs', 'vs_dab'); this.thing = paint('oil far things', 'vs_thing');
    this.parts = device.createBuffer({ label: 'oil parts', size: 7 * 256, usage: U.UNIFORM | U.COPY_DST }); this.args = device.createBuffer({ label: 'oil draws', size: 64, usage: U.STORAGE | U.INDIRECT | U.COPY_SRC });
  }
  private store(label: string, f: Float32Array<ArrayBuffer>, old?: GPUBuffer) { let b = old; if (!b || b.size < f.byteLength) { b?.destroy(); b = this.device.createBuffer({ label, size: Math.max(48, Math.ceil(f.byteLength * 1.3 / 48) * 48), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); this.groups = undefined; } if (f.byteLength) this.device.queue.writeBuffer(b, 0, f); return b; }
  take(r: OilRecords) { this.of = r; this.records = this.store('oil records', r.data, this.records); const n = r.data.length / WORDS, make = (label: string, size: number) => this.device.createBuffer({ label, size, usage: GPUBufferUsage.STORAGE }); this.blocks?.destroy(); this.list?.destroy(); this.blocks = make('oil blocks', 36 * (Math.ceil(n / 256) + 4)); this.list = make('oil list', 4 * Math.max(1, n)); this.groups = undefined; }
  /** `sky`: this frame's strokes behind everything. */
  encode(enc: GPUCommandEncoder, seen: GPUTexture, target: GPUTextureView, format: GPUTextureFormat, nx: number, ny: number, sky: OilRecords, unitPx: number) {
    const d = this.device, of = this.of!; this.sky = this.store('oil sky', sky.data, this.sky); if (this.lit?.format !== format) { this.lit = { format, pipe: d.createRenderPipeline({ label: 'oil light', layout: 'auto', vertex: { module: this.module, entryPoint: 'vs_page' }, fragment: { module: this.module, entryPoint: 'fs_page', targets: [{ format }] } }) }; this.groups = undefined; }
    const tx = Math.ceil(Math.fround(seen.width / Math.fround(10 * unitPx))), ty = Math.ceil(Math.fround(seen.height / Math.fround(10 * unitPx)));
    this.asked = { records: of.count.reduce((a, b) => a + b, 0), sky: sky.count[0]! + sky.count[1]!, squares: tx * ty };
    if (this.last !== seen) { this.last = seen; this.paint?.destroy(); this.high?.destroy(); for (const c of this.cells) c.destroy(); const tex = (label: string, f: GPUTextureFormat) => d.createTexture({ label, size: [seen.width, seen.height], format: f, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }); this.paint = tex('oil paint', 'rgba16float'); this.high = tex('oil height', 'r16float'); this.things?.destroy(); this.things = d.createBuffer({ label: 'oil far things', size: 48 * (tx + 1) * (ty + 1), usage: GPUBufferUsage.STORAGE }); this.cells = [48, 16, 16].map((b, i) => d.createBuffer({ label: 'oil cells ' + i, size: b * nx * ny, usage: GPUBufferUsage.STORAGE })); this.groups = undefined; }
    // Parts 0-3: the galaxy's coats; 4, 5: the sky's; 6: what is counted.
    const part = new Uint32Array(7 * 64), first = of.count.map(c => Math.ceil(c * COUNTED)); for (let k = 0; k < 4; k++) part.set([of.start[k]!, of.count[k]!, 1], 64 * k); for (let k = 0; k < 2; k++) part.set([sky.start[k]!, sky.count[k]!], 64 * (4 + k)); part.set([...of.start, ...of.count, ...first], 64 * 6); d.queue.writeBuffer(this.parts, 0, part);
    if (!this.groups) { const b = (binding: number, buffer: GPUBuffer) => ({ binding, resource: { buffer } }), t = (binding: number, x: GPUTexture) => ({ binding, resource: x.createView() }), at = (binding: number, k: number, size: number) => ({ binding, resource: { buffer: this.parts, offset: 256 * k, size } }), g = (p: GPUComputePipeline | GPURenderPipeline, entries: GPUBindGroupEntry[]) => d.createBindGroup({ layout: p.getBindGroupLayout(0), entries }), u = b(0, this.uniform), [tone, have, cut] = this.cells as [GPUBuffer, GPUBuffer, GPUBuffer];
      this.groups = { cells: [g(this.pipes.tones, [u, t(1, seen), b(3, tone), b(4, have)]), g(this.pipes.offered, [u, b(2, this.records!), b(4, have), at(11, 6, 48)]), g(this.pipes.cutoff, [u, b(3, tone), b(4, have), b(5, cut)]), g(this.pipes.keep, [u, b(2, this.records!), b(6, tone), b(7, cut), at(11, 6, 48), b(12, this.blocks!)]), g(this.pipes.sum, [at(11, 6, 48), b(12, this.blocks!), b(13, this.args)]), g(this.pipes.write_list, [at(11, 6, 48), b(12, this.blocks!), b(14, this.list!)]), g(this.pipes.find, [u, t(1, seen), b(16, this.things!)])], dab: [0, 1, 2, 3, 4, 5].map(k => g(this.dab, [u, t(1, seen), b(2, k < 4 ? this.records! : this.sky!), b(6, tone), b(7, cut), at(10, k, 16), b(15, this.list!)])), thing: g(this.thing, [u, b(17, this.things!)]), lit: g(this.lit.pipe, [u, b(6, tone), t(8, this.paint!), t(9, this.high!)]) }; }
    const c = enc.beginComputePass({ label: 'oil cells' }), run = (p: keyof OilPart['pipes'], i: number, x: number, y = 1) => { c.setPipeline(this.pipes[p]); c.setBindGroup(0, this.groups!.cells[i]!); c.dispatchWorkgroups(x, y); }; run('tones', 0, Math.ceil(nx / 8), Math.ceil(ny / 8)); run('offered', 1, Math.max(1, Math.ceil(first.reduce((a, b) => a + b, 0) / 64))); run('cutoff', 2, Math.ceil(nx / 8), Math.ceil(ny / 8)); const blocks = of.count.reduce((n, c) => n + Math.ceil(c / 256), 0); if (blocks) run('keep', 3, blocks); run('sum', 4, 1); if (blocks) run('write_list', 5, blocks); run('find', 6, Math.ceil(tx / 8), Math.ceil(ty / 8)); c.end();
    const m = enc.beginRenderPass({ label: 'oil dabs', colorAttachments: [{ view: this.paint!.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }, { view: this.high!.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] }); m.setPipeline(this.dab); for (let k = 0; k < 4; k++) { if (k < 2 && sky.count[k]) { m.setBindGroup(0, this.groups.dab[4 + k]!); m.draw(4, sky.count[k]!); } m.setBindGroup(0, this.groups.dab[k]!); m.drawIndirect(this.args, 16 * k); } m.setPipeline(this.thing); m.setBindGroup(0, this.groups.thing); m.draw(4, tx * ty); m.end();
    const p = enc.beginRenderPass({ label: 'oil light', colorAttachments: [{ view: target, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] }); p.setPipeline(this.lit.pipe); p.setBindGroup(0, this.groups.lit); p.draw(3); p.end();
  }
  destroy() { for (const r of [this.records, this.sky, this.parts, this.args, this.blocks, this.list, this.things, this.paint, this.high, ...this.cells]) r?.destroy(); }
}

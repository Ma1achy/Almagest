/**
 * The web of matter over the finished picture, a labelled view: brightness is matter along the line, hue is the heat of its gas, and on it the engine's own galaxies. Laws: early-web.wgsl;
 * blocks: early/web.ts; numbers of the views: early/web-view.ts.
 *
 * Holds while it is on: two images of sums at half the picture's size with their coarser copies (2 x 15 MB at 3024 x 1890), one block as given and as moved (5.1 MB), the galaxies' plane
 * (8 bytes a point of the picture, 46 MB at 3024 x 1890). The blocks themselves lie in ordinary memory, 0.5 MB each, at most 800. All of it goes when the view is switched off.
 */
import { WEB } from '../../early/ask';
import { BLOCK, POINTS, SIDE, blocksInView } from '../../early/view-blocks';
import type { WebView } from '../../early/web-view';
import type { Jobs } from '../../engine/jobs';
import wgsl from '../../shaders/photometric/early-web.wgsl?raw';
import stampWgsl from '../../shaders/photometric/early-stamps.wgsl?raw';
import { retire } from './retired';

interface Block { moved: Int16Array<ArrayBuffer>; span: Float32Array; halos: Float32Array<ArrayBuffer> }
const HALOS = 512, LEVELS = 7, MOST = 800;
/** Blocks laid down in one frame at rest, and while the view changes: 2 million and 33 thousand samples each; and the most for a frame that waits for them. */
const AT_REST = 3, MOVING = 48, AT_ONCE = 96;

export class EarlyWeb {
  private readonly pipes: { move: GPUComputePipeline; lay: GPUComputePipeline }; private readonly tones = new Map<GPUTextureFormat, GPURenderPipeline>(); private readonly module: GPUShaderModule;
  private readonly stamps: GPURenderPipeline;
  private readonly uniform: GPUBuffer; private readonly tone: GPUBuffer; private readonly given: GPUBuffer; private readonly halos: GPUBuffer; private readonly moved: GPUBuffer;
  private sums: GPUBuffer[] = []; private stars?: GPUTexture; private people?: { buffer: GPUBuffer; count: number; key: string };
  private readonly blocks = new Map<string, Block>(); private readonly hopeless = new Set<string>();
  private size: [number, number] = [0, 0]; private key = ''; private at = 0; private front = -1; private frontCoarse = true; private fine = false; private had = 0;
  /** Blocks in view that are not made yet, and whether another frame is wanted. */
  missing = 0; pending = false;

  constructor(private readonly device: GPUDevice) {
    this.module = device.createShaderModule({ label: 'early web', code: wgsl });
    const pipe = (entryPoint: string) => device.createComputePipeline({ label: `early web ${entryPoint}`, layout: 'auto', compute: { module: this.module, entryPoint } });
    this.pipes = { move: pipe('cs_move'), lay: pipe('cs_lay') };
    const add: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one', operation: 'add' }, m = device.createShaderModule({ label: 'early web galaxies', code: stampWgsl });
    this.stamps = device.createRenderPipeline({ label: 'early web galaxies', layout: 'auto', primitive: { topology: 'triangle-strip' }, vertex: { module: m, entryPoint: 'vs_stamp' }, fragment: { module: m, entryPoint: 'fs_stamp', targets: [{ format: 'rgba16float', blend: { color: add, alpha: add } }] } });
    const buffer = (label: string, size: number, usage: number) => device.createBuffer({ label: `early web: ${label}`, size, usage });
    this.uniform = buffer('block', 144 + 16, 0x48); this.tone = buffer('tone', 48, 0x48); this.given = buffer('given', 8 * SIDE ** 3, 0x88); this.halos = buffer('halos', 48 * HALOS, 0x88); this.moved = buffer('moved', 16 * 66 ** 3, 0x80);
  }
  get held(): number { return this.sums.reduce((a, b) => a + b.size, 0) + (this.stars ? 8 * this.stars.width * this.stars.height : 0) + this.given.size + this.halos.size + this.moved.size; }
  destroy(): void { retire(this.device, ...this.sums, this.stars, this.people?.buffer, this.uniform, this.tone, this.given, this.halos, this.moved); this.sums = []; this.blocks.clear(); }

  /** Asks for blocks and galaxies, lays down what is there. `whole`: nothing may wait for another frame. */
  update(jobs: Jobs, v: WebView, width: number, height: number, whole: boolean): void {
    const w = Math.ceil(width / 2), h = Math.ceil(height / 2);
    if (this.size[0] !== w || this.size[1] !== h) {
      let n = 0, a = w, b = h; for (let l = 0; l < LEVELS; l++) { n += a * b; a = (a + 1) >> 1; b = (b + 1) >> 1; }
      retire(this.device, ...this.sums, this.stars); this.size = [w, h]; this.key = ''; this.front = -1;
      this.sums = [0, 1].map(i => this.device.createBuffer({ label: `early web: sums ${i}`, size: 8 * n, usage: 0x80 | 0x8 }));
      this.stars = this.device.createTexture({ label: 'early web: galaxies', size: [width, height], format: 'rgba16float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    }
    const list = blocksInView(v.eye, v.rows, [v.tan, v.tan * height / width], v.near, v.far).slice(0, MOST), here: { name: string; cell: number[] }[] = [], wants = new Map<string, (made: object) => void>();
    this.missing = 0;
    for (const [i, cell] of list.entries()) {
      const z = v.redshift(cell), name = `${v.seed}|${z}|${cell}`;
      if (this.blocks.has(name)) { here.push({ name, cell }); continue; }
      if (this.hopeless.has(name)) continue;
      const key = jobs.ask(WEB, 'block', { seed: v.seed, z, cell }, 100 - i / list.length);
      if (jobs.hopeless(key)) this.hopeless.add(name); else { this.missing++; wants.set(key, made => { this.blocks.set(name, made as Block); }); }
    }
    for (const p of v.people) if (this.people?.key !== JSON.stringify(v.people)) wants.set(jobs.ask(WEB, 'people', p, 101), made => this.takePeople(made as { rows: Float32Array<ArrayBuffer> }, JSON.stringify(v.people)));
    jobs.begin(WEB);
    for (const d of jobs.take(WEB, 64e6)) wants.get(d.key)?.(d.made);
    if (this.blocks.size > MOST) { const now = new Set(here.map(b => b.name)); for (const k of this.blocks.keys()) { if (this.blocks.size <= MOST) break; if (!now.has(k)) this.blocks.delete(k); } }
    // A picture is laid down anew when the view has changed, and when a tenth more blocks have come or all.
    const key = JSON.stringify([v, w, h]), more = here.length > this.had && (this.missing === 0 || here.length > 1.1 * this.had), still = key === this.key;
    if (!still || more) { this.fine = still || whole; this.key = key; this.at = 0; this.had = here.length; }
    else if (!this.fine && this.at >= here.length) { this.fine = true; this.at = 0; }
    const back = this.front === 0 ? 1 : 0, todo = here.slice(0, this.had);
    if (this.at < todo.length) {
      if (this.at === 0) { const e = this.device.createCommandEncoder(); e.clearBuffer(this.sums[back]!); this.device.queue.submit([e.finish()]); }
      const n = whole ? AT_ONCE : this.fine ? AT_REST : MOVING, sub = this.fine ? v.sub : 1;
      for (const b of todo.slice(this.at, this.at + n)) this.lay(this.blocks.get(b.name)!, b.cell, v, this.sums[back]!, this.fine ? v.refine : 1, sub);
      this.at += n;
      if (this.at >= todo.length) { this.front = back; this.frontCoarse = !this.fine; }
    }
    this.pending = this.missing > 0 && !jobs.idle(WEB) || this.at < todo.length || this.frontCoarse && todo.length > 0 || v.people.length > 0 && !this.people && !jobs.idle(WEB);
  }
  private takePeople(made: { rows: Float32Array<ArrayBuffer> }, key: string) {
    retire(this.device, this.people?.buffer);
    const buffer = this.device.createBuffer({ label: 'early web: galaxies', size: Math.max(48, made.rows.byteLength), usage: 0x88 }); this.device.queue.writeBuffer(buffer, 0, made.rows);
    this.people = { buffer, count: made.rows.length / 12, key };
  }
  private lay(b: Block, cell: readonly number[], v: WebView, to: GPUBuffer, refine: number, sub: number) {
    const [w, h] = this.size, f = new Float32Array(40), u = new Uint32Array(f.buffer), n = Math.min(HALOS, b.halos.length / 12), foc = w / 2 / v.tan;
    f.set([...cell.map((c, i) => c * BLOCK - v.eye[i]!), BLOCK / POINTS / refine, ...v.rows[0], w / 2, ...v.rows[1], h / 2, ...v.rows[2], foc, v.near, v.far, v.fade, v.soft, b.span[3]!, b.span[4]!, b.span[5]!, Number(v.knots)]);
    u.set([POINTS * refine, 1, sub, n], 24); u.set([w, h, 0, POINTS * refine], 28); f.set([b.span[0]!, b.span[1]!, b.span[2]!, 0], 32);
    const q = this.device.queue, g = (pipe: GPUComputePipeline, use: number[]) => this.device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [this.uniform, this.given, this.halos, this.moved, to].map((buffer, binding) => ({ binding, resource: { buffer } })).filter(e => use.includes(e.binding)) });
    q.writeBuffer(this.uniform, 0, f); q.writeBuffer(this.given, 0, b.moved); if (n) q.writeBuffer(this.halos, 0, b.halos, 0, 12 * n);
    // Each block goes alone: no piece of work is longer than one.
    const e = this.device.createCommandEncoder({ label: 'early web' }), p = e.beginComputePass({ label: 'early web' }), m = Math.ceil((POINTS * refine + 2) / 4), l = POINTS * refine / 4;
    p.setPipeline(this.pipes.move); p.setBindGroup(0, g(this.pipes.move, [0, 1, 2, 3])); p.dispatchWorkgroups(m, m, m);
    p.setPipeline(this.pipes.lay); p.setBindGroup(0, g(this.pipes.lay, [0, 2, 3, 4])); p.dispatchWorkgroups(l, l, l);
    p.end(); q.submit([e.finish()]);
  }

  encode(enc: GPUCommandEncoder, target: GPUTextureView, format: GPUTextureFormat, v: WebView, width: number, height: number): void {
    if (this.front < 0) return;
    let pipe = this.tones.get(format);
    if (!pipe) this.tones.set(format, pipe = this.device.createRenderPipeline({ label: 'early web tone', layout: 'auto', vertex: { module: this.module, entryPoint: 'vs_full' }, fragment: { module: this.module, entryPoint: 'fs_tone', targets: [{ format }] } }));
    const s = enc.beginRenderPass({ label: 'early web galaxies', colorAttachments: [{ view: this.stars!.createView(), loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' }] });
    if (this.people?.count) {
      const u = this.device.createBuffer({ label: 'early web: view', size: 96, usage: 0x48, mappedAtCreation: true });
      new Float32Array(u.getMappedRange()).set([...v.eye, v.grow, ...v.rows[0], width, ...v.rows[1], height, ...v.rows[2], width / 2 / v.tan, v.near, v.far, v.fade, v.unit * (width / 1600) ** 2]); u.unmap(); retire(this.device, u);
      s.setPipeline(this.stamps); s.setBindGroup(0, this.device.createBindGroup({ layout: this.stamps.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: u } }, { binding: 1, resource: { buffer: this.people.buffer } }] })); s.draw(4, this.people.count);
    }
    s.end();
    this.device.queue.writeBuffer(this.tone, 0, Float32Array.of(...this.size, width, height, v.mean, v.boost, v.lift, v.melt, v.exposure, 1.2, v.floor, 1));
    const p = enc.beginRenderPass({ label: 'early web tone', colorAttachments: [{ view: target, loadOp: 'load', storeOp: 'store' }] });
    p.setPipeline(pipe);
    p.setBindGroup(1, this.device.createBindGroup({ layout: pipe.getBindGroupLayout(1), entries: [{ binding: 0, resource: { buffer: this.tone } }, { binding: 1, resource: { buffer: this.sums[this.front]! } }, { binding: 2, resource: this.stars!.createView() }] }));
    p.draw(3); p.end();
  }
}

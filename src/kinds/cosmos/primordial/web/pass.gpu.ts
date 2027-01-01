import { WEB } from '../ask';
import { darkOf, type DarkMade } from './dark';
import { neighbourRows } from './flight';
import { blockOf, peopleOf } from './map';
import { BLOCK, POINTS, SIDE, blocksInView } from '../view-blocks';
import type { WebView } from './view';
import type { Jobs } from '../../../../engine/run/jobs/queue';
import wgsl from './pass.wgsl?raw';
import numbersWgsl from '../../../../core/math/numbers.wgsl?raw';
import srgbWgsl from '../../../../engine/render/shaders/srgb.wgsl?raw';
import { resolveWgslModule } from '../../../../engine/render/gpu/wgsl-modules';
import darkWgsl from './dark.wgsl?raw';
import stampWgsl from './stamps.wgsl?raw';
import { retire } from '../../../../engine/render/gpu/memory/retired.gpu';

type Mark = 'stamp' | 'streak' | 'dark' | 'grain';
interface People { buffer: GPUBuffer; count: number }
interface Block { moved: Int16Array<ArrayBuffer>; span: Float32Array; halos: Float32Array<ArrayBuffer> }
const HALOS = 512, LEVELS = 7, MOST = 800;
const AT_REST = 3, MOVING = 48, AT_ONCE = 96;

export class EarlyWeb {
  private readonly pipes: { move: GPUComputePipeline; lay: GPUComputePipeline }; private readonly tones = new Map<string, GPURenderPipeline>(); private readonly module: GPUShaderModule;
  private readonly stars_: Partial<Record<Mark, GPURenderPipeline>> = {}; private field?: { texture: GPUTexture; made: Pick<DarkMade, 'most' | 'spread'> };
  private readonly uniform: GPUBuffer; private readonly tone: GPUBuffer; private readonly given: GPUBuffer; private readonly halos: GPUBuffer; private readonly moved: GPUBuffer;
  private sums: GPUBuffer[] = []; private stars?: GPUTexture; private readonly people = new Map<string, People>(); private near?: People; private laid = 1;
  private readonly blocks = new Map<string, Block>(); private readonly hopeless = new Set<string>();
  private size: [number, number] = [0, 0]; private key = ''; private at = 0; private front = -1; private frontCoarse = true; private fine = false; private had = 0;
  missing = 0; pending = false;

  constructor(private readonly device: GPUDevice) {
    this.module = device.createShaderModule({ label: 'early web', code: resolveWgslModule('kinds/cosmos/primordial/web/pass.wgsl', { 'kinds/cosmos/primordial/web/pass.wgsl': wgsl, 'engine/render/shaders/srgb.wgsl': srgbWgsl, 'core/math/numbers.wgsl': numbersWgsl }) });
    const pipe = (entryPoint: string) => device.createComputePipeline({ label: `early web ${entryPoint}`, layout: 'auto', compute: { module: this.module, entryPoint } });
    this.pipes = { move: pipe('cs_move'), lay: pipe('cs_lay') };
    const buffer = (label: string, size: number, usage: number) => device.createBuffer({ label: `early web: ${label}`, size, usage });
    this.uniform = buffer('block', 144 + 16, 0x48); this.tone = buffer('tone', 48, 0x48); this.given = buffer('given', 8 * SIDE ** 3, 0x88); this.halos = buffer('halos', 48 * HALOS, 0x88); this.moved = buffer('moved', 16 * 66 ** 3, 0x80);
  }
  private pipe(kind: Mark): GPURenderPipeline {
    let p = this.stars_[kind]; if (p) return p; const flat = kind === 'dark' || kind === 'grain';
    const add: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one', operation: 'add' }, module = this.device.createShaderModule({ label: `early web ${kind}`, code: flat ? numbersWgsl + darkWgsl : stampWgsl });
    p = this.device.createRenderPipeline({ label: `early web ${kind}`, layout: 'auto', primitive: { topology: flat ? 'triangle-list' : 'triangle-strip' }, vertex: { module, entryPoint: flat ? 'vs_full' : `vs_${kind}` }, fragment: { module, entryPoint: `fs_${kind}`, targets: [{ format: 'rgba16float', blend: { color: add, alpha: add } }] } });
    return this.stars_[kind] = p;
  }
  get held(): number { return this.sums.reduce((a, b) => a + b.size, 0) + (this.stars ? 8 * this.stars.width * this.stars.height : 0) + this.given.size + this.halos.size + this.moved.size + [...this.people.values(), ...this.near ? [this.near] : []].reduce((a, p) => a + p.buffer.size, 0) + (this.field ? 336 * 112 * 112 : 0); }
  destroy(): void { retire(this.device, ...this.sums, this.stars, this.near?.buffer, this.field?.texture, ...[...this.people.values()].map(p => p.buffer), this.uniform, this.tone, this.given, this.halos, this.moved); this.sums = []; this.blocks.clear(); this.people.clear(); this.near = undefined; this.field = undefined; }

  update(jobs: Jobs, v: WebView, width: number, height: number, whole: boolean): void {
    const w = Math.ceil(width / 2), h = Math.ceil(height / 2);
    if (this.size[0] !== w || this.size[1] !== h) {
      let n = 0, a = w, b = h; for (let l = 0; l < LEVELS; l++) { n += a * b; a = (a + 1) >> 1; b = (b + 1) >> 1; }
      retire(this.device, ...this.sums, this.stars); this.size = [w, h]; this.key = ''; this.front = -1;
      this.sums = [0, 1].map(i => this.device.createBuffer({ label: `early web: sums ${i}`, size: 8 * n, usage: 0x80 | 0x8 }));
      this.stars = this.device.createTexture({ label: 'early web: galaxies', size: [width, height], format: 'rgba16float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    }
    const eyes = v.eyes ?? [v.eye], list = eyes.length ? blocksInView(v.eye, v.rows, [v.tan, v.tan * height / width], v.near, v.far + (v.shut ?? 0)).slice(0, MOST) : [], here: { name: string; cell: number[] }[] = [], wants = new Map<string, (made: object) => void>();
    this.missing = 0;
    for (const [i, cell] of list.entries()) {
      const z = v.redshift(cell), name = `${v.seed}|${z}|${cell}`;
      if (this.blocks.has(name)) { here.push({ name, cell }); continue; }
      if (this.hopeless.has(name)) continue;
      const key = jobs.ask(WEB, 'block', { seed: v.seed, z, cell }, 100 - i / list.length);
      if (jobs.hopeless(key)) this.hopeless.add(name); else { this.missing++; wants.set(key, made => { this.blocks.set(name, made as Block); }); }
    }
    const asks = [...v.people.map(p => ['people', p] as const), ...(v.beam ?? []).map(p => ['beam', p] as const)], crowd = asks.map(p => JSON.stringify(p[1])); let people = 0;
    for (const [i, k] of crowd.entries()) if (!this.people.has(k)) { const job = jobs.ask(WEB, asks[i]![0], asks[i]![1], 101 - i / asks.length); if (!jobs.hopeless(job)) people++; wants.set(job, made => { this.people.set(k, this.rows((made as { rows: Float32Array<ArrayBuffer> }).rows)); people--; }); }
    if (!people) for (const [k, p] of this.people) if (!crowd.includes(k)) { retire(this.device, p.buffer); this.people.delete(k); }
    if (v.dark && !this.field) { const job = jobs.ask(WEB, 'dark', { seed: v.seed }, 102); if (!jobs.hopeless(job)) people++; wants.set(job, made => { this.takeField(made as DarkMade); people--; }); }
    if (v.neighbours !== undefined) this.near ??= this.rows(neighbourRows(v));
    jobs.begin(WEB);
    for (const d of jobs.take(WEB, 64e6)) wants.get(d.key)?.(d.made);
    if (this.blocks.size > MOST) { const now = new Set(here.map(b => b.name)); for (const k of this.blocks.keys()) { if (this.blocks.size <= MOST) break; if (!now.has(k)) this.blocks.delete(k); } }
    const key = JSON.stringify([v.seed, eyes, v.rows, v.tan, v.near, v.far, v.fade, v.soft, v.sub, v.refine, v.knots, w, h, list.length && v.redshift(list[0]!)]), more = here.length > this.had && (this.missing === 0 || here.length > 1.1 * this.had), still = key === this.key;
    if (!still || more) { this.fine = still || whole; this.key = key; this.at = 0; this.had = here.length; }
    else if (!this.fine && this.at >= here.length) { this.fine = true; this.at = 0; }
    if (!eyes.length && this.front < 0) { const e = this.device.createCommandEncoder(); e.clearBuffer(this.sums[0]!); this.device.queue.submit([e.finish()]); this.front = 0; this.frontCoarse = false; this.laid = 1; }
    const back = this.front === 0 ? 1 : 0, todo = here.slice(0, this.had);
    if (this.at < todo.length) {
      if (this.at === 0) { const e = this.device.createCommandEncoder(); e.clearBuffer(this.sums[back]!); this.device.queue.submit([e.finish()]); }
      const n = whole ? AT_ONCE : this.fine ? AT_REST : MOVING, sub = this.fine ? v.sub : 1;
      for (const b of todo.slice(this.at, this.at + n)) for (const eye of eyes) this.lay(this.blocks.get(b.name)!, b.cell, v, eye, this.sums[back]!, this.fine ? v.refine : 1, sub);
      this.at += n;
      if (this.at >= todo.length) { this.front = back; this.laid = eyes.length; this.frontCoarse = !this.fine; }
    }
    this.pending = this.missing > 0 && !jobs.idle(WEB) || this.at < todo.length || this.frontCoarse && todo.length > 0 || people > 0 && !jobs.idle(WEB);
  }
  private rows(rows: Float32Array<ArrayBuffer>): People {
    const buffer = this.device.createBuffer({ label: 'early web: galaxies', size: Math.max(48, rows.byteLength), usage: 0x88 }); this.device.queue.writeBuffer(buffer, 0, rows);
    return { buffer, count: rows.length / 12 };
  }
  private takeField({ field, most, spread }: DarkMade) {
    const size = [112, 112, 336], texture = this.device.createTexture({ label: 'early web: matter in the dark', size, dimension: '3d', format: 'r8snorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    this.device.queue.writeTexture({ texture }, field, { bytesPerRow: 112, rowsPerImage: 112 }, size); this.field = { texture, made: { most, spread } };
  }
  private lay(b: Block, cell: readonly number[], v: WebView, eye: readonly number[], to: GPUBuffer, refine: number, sub: number) {
    const [w, h] = this.size, f = new Float32Array(40), u = new Uint32Array(f.buffer), n = Math.min(HALOS, b.halos.length / 12), foc = w / 2 / v.tan;
    f.set([...cell.map((c, i) => c * BLOCK - eye[i]!), BLOCK / POINTS / refine, ...v.rows[0], w / 2, ...v.rows[1], h / 2, ...v.rows[2], foc, v.near, v.far, v.fade, v.soft, b.span[3]!, b.span[4]!, b.span[5]!, Number(v.knots)]);
    u.set([POINTS * refine, 1, sub, n], 24); u.set([w, h, 0, POINTS * refine], 28); f.set([b.span[0]!, b.span[1]!, b.span[2]!, 0], 32);
    const q = this.device.queue, g = (pipe: GPUComputePipeline, use: number[]) => this.device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [this.uniform, this.given, this.halos, this.moved, to].map((buffer, binding) => ({ binding, resource: { buffer } })).filter(e => use.includes(e.binding)) });
    q.writeBuffer(this.uniform, 0, f); q.writeBuffer(this.given, 0, b.moved); if (n) q.writeBuffer(this.halos, 0, b.halos, 0, 12 * n);
    const e = this.device.createCommandEncoder({ label: 'early web' }), p = e.beginComputePass({ label: 'early web' }), m = Math.ceil((POINTS * refine + 2) / 4), l = POINTS * refine / 4;
    p.setPipeline(this.pipes.move); p.setBindGroup(0, g(this.pipes.move, [0, 1, 2, 3])); p.dispatchWorkgroups(m, m, m);
    p.setPipeline(this.pipes.lay); p.setBindGroup(0, g(this.pipes.lay, [0, 2, 3, 4])); p.dispatchWorkgroups(l, l, l);
    p.end(); q.submit([e.finish()]);
  }

  prepareDirect(v: WebView, width: number, height: number, maxBlocks = 24): boolean {
    const w = Math.ceil(width / 2), h = Math.ceil(height / 2);
    if (this.size[0] !== w || this.size[1] !== h) {
      let n = 0, a = w, b = h;
      for (let l = 0; l < LEVELS; l++) { n += a * b; a = (a + 1) >> 1; b = (b + 1) >> 1; }
      retire(this.device, ...this.sums, this.stars);
      this.size = [w, h];
      this.key = '';
      this.front = -1;
      this.sums = [0, 1].map(i => this.device.createBuffer({ label: `early web: sums ${i}`, size: 8 * n, usage: 0x80 | 0x8 }));
      this.stars = this.device.createTexture({ label: 'early web: galaxies', size: [width, height], format: 'rgba16float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    }
    const eyes = v.eyes ?? [v.eye];
    const list = eyes.length ? blocksInView(v.eye, v.rows, [v.tan, v.tan * height / width], v.near, v.far + (v.shut ?? 0)).slice(0, maxBlocks) : [];
    const key = JSON.stringify([v.seed, eyes, v.rows, v.tan, v.near, v.far, v.fade, v.soft, v.sub, v.refine, v.knots, w, h, v.dark?.frame, list.length && v.redshift(list[0]!)]);
    if (v.dark && !this.field) this.takeField(darkOf(v.seed));
    for (const p of v.people) {
      const k = JSON.stringify(p);
      if (!this.people.has(k)) this.people.set(k, this.rows(peopleOf(p).rows));
    }
    if (key !== this.key || this.front < 0) {
      this.key = key;
      const target = this.front === 0 ? 1 : 0;
      const clearEnc = this.device.createCommandEncoder();
      clearEnc.clearBuffer(this.sums[target]!);
      this.device.queue.submit([clearEnc.finish()]);
      for (const cell of list) {
        const z = v.redshift(cell);
        const name = `${v.seed}|${z}|${cell}`;
        let block = this.blocks.get(name);
        if (!block) {
          block = blockOf({ seed: v.seed, z, cell });
          this.blocks.set(name, block);
        }
        for (const eye of eyes) this.lay(block, cell, v, eye, this.sums[target]!, v.refine, v.sub);
      }
      this.front = target;
      this.laid = Math.max(1, eyes.length);
      this.frontCoarse = false;
    }
    const enc = this.device.createCommandEncoder({ label: 'early web stars' });
    this.encodeStarsPass(enc, v, width, height);
    this.device.queue.submit([enc.finish()]);
    return this.front >= 0;
  }

  private encodeStarsPass(enc: GPUCommandEncoder, v: WebView, width: number, height: number): void {
    const s = enc.beginRenderPass({ label: 'early web galaxies', colorAttachments: [{ view: this.stars!.createView(), loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' }] });
    const uniform = (label: string, n: number, vals: number[]) => {
      const u = this.device.createBuffer({ label: `early web: ${label}`, size: 4 * n, usage: 0x48, mappedAtCreation: true });
      new Float32Array(u.getMappedRange()).set(vals);
      u.unmap();
      retire(this.device, u);
      return { buffer: u };
    };
    const put = (kind: Mark, what: GPUBindingResource[], ...n: [number, number?]) => {
      const p = this.pipe(kind);
      s.setPipeline(p);
      s.setBindGroup(0, this.device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: what.map((resource, binding) => ({ binding, resource })) }));
      s.draw(...n);
    };
    const share = v.share ?? 1, shut = v.shut ?? 0, d = v.dark, foc = width / 2 / v.tan;
    if (d && this.field) {
      const { made, texture } = this.field, k = Math.min(made.spread.length - 1, d.frame), j = Math.floor(k), spread = made.spread[j]! + (k - j) * ((made.spread[j + 1] ?? made.spread[j]!) - made.spread[j]!);
      put('dark', [uniform('dark', 12, [width, height, v.tan, d.gone, ...d.fog.map(c => c * d.share), made.most / spread, ...d.glow.map(c => c * d.share), d.ripple]), texture.createView(), this.device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'mirror-repeat', addressModeV: 'mirror-repeat' })], 3);
    }
    const camera = (grow: number) => [...v.eye, grow, ...v.rows[0], width, ...v.rows[1], height, ...v.rows[2], foc];
    if (share > 0) for (const p of v.people) { const c = this.people.get(JSON.stringify(p)); if (c?.count) put(shut ? 'streak' : 'stamp', [uniform('view', 24, [...camera(v.grow), v.nearest, v.far, v.fade, v.unit * share * (width / 1600) ** 2, shut, 0, 0, Math.max(1, width / 1280)]), { buffer: c.buffer }], 4, c.count); }
    for (const p of v.beam ?? []) { const c = this.people.get(JSON.stringify(p)); if (c?.count) put('stamp', [uniform('beam', 24, [...camera(1), 0, 1e9, 1e9, (width / 1600) ** 2, 0, 0, 0, 1]), { buffer: c.buffer }], 4, c.count); }
    if (v.grain) put('grain', [uniform('grain', 12, [width, height, v.tan, 0, ...v.grain.noise.map(c => c * width / 1600), 0, ...v.grain.dark, 0])], 3);
    if (v.neighbours && this.near) put('stamp', [uniform('neighbours', 24, [...camera(1), 0, 1e9, 1e9, v.neighbours * (width / 1280) ** 2, 0, 0, 0, 1]), { buffer: this.near.buffer }], 4, this.near.count);
    s.end();
  }

  private tonePipeline(format: GPUTextureFormat, withDepth: boolean): GPURenderPipeline {
    const key = `${format}|${withDepth ? 'depth' : 'flat'}`;
    let pipe = this.tones.get(key);
    if (!pipe) {
      pipe = this.device.createRenderPipeline({
        label: 'early web tone',
        layout: 'auto',
        vertex: { module: this.module, entryPoint: 'vs_full' },
        fragment: { module: this.module, entryPoint: 'fs_tone', targets: [{ format }] },
        depthStencil: withDepth ? { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'always' } : undefined,
      });
      this.tones.set(key, pipe);
    }
    return pipe;
  }

  drawIntoPass(pass: GPURenderPassEncoder, format: GPUTextureFormat, v: WebView, width: number, height: number): boolean {
    if (this.front < 0 || !this.stars) return false;
    const share = v.share ?? 1;
    const pipe = this.tonePipeline(format, true);
    this.device.queue.writeBuffer(this.tone, 0, Float32Array.of(...this.size, width, height, v.mean, v.boost, v.lift * share, v.melt, v.exposure, v.sat ?? 1.2, v.floor * share, this.laid));
    pass.setPipeline(pipe);
    pass.setBindGroup(1, this.device.createBindGroup({ layout: pipe.getBindGroupLayout(1), entries: [{ binding: 0, resource: { buffer: this.tone } }, { binding: 1, resource: { buffer: this.sums[this.front]! } }, { binding: 2, resource: this.stars.createView() }] }));
    pass.draw(3);
    return true;
  }

  encode(enc: GPUCommandEncoder, target: GPUTextureView, format: GPUTextureFormat, v: WebView, width: number, height: number): void {
    if (this.front < 0) return;
    const pipe = this.tonePipeline(format, false);
    this.encodeStarsPass(enc, v, width, height);
    const share = v.share ?? 1;
    this.device.queue.writeBuffer(this.tone, 0, Float32Array.of(...this.size, width, height, v.mean, v.boost, v.lift * share, v.melt, v.exposure, v.sat ?? 1.2, v.floor * share, this.laid));
    const p = enc.beginRenderPass({ label: 'early web tone', colorAttachments: [{ view: target, loadOp: 'load', storeOp: 'store' }] });
    p.setPipeline(pipe);
    p.setBindGroup(1, this.device.createBindGroup({ layout: pipe.getBindGroupLayout(1), entries: [{ binding: 0, resource: { buffer: this.tone } }, { binding: 1, resource: { buffer: this.sums[this.front]! } }, { binding: 2, resource: this.stars!.createView() }] }));
    p.draw(3); p.end();
  }
}

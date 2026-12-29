/**
 * Pictures of the early universe that have a march of their own, over the finished picture: gas lit from inside (first star, first stars, first explosion, a galaxy in the bubble it has cleared, a quasar's
 * halo; early/first-gas-view.ts, first-gas.wgsl) and early galaxies from near by (early/young-view.ts, young.wgsl). Made in strips, a few a frame, then kept while the view stays. Holds while it is on: a
 * block of gas 32 MB at most, the light's reach 0.1 MB, the picture at half size 8 bytes a point (11 MB at 3024 x 1890), and what stands behind and before it 16 bytes a point each until the picture is made.
 */
import { WEB } from '../../early/ask';
import { HALO, LIT, behindOf, isLit, marchRow, stamped, starsOf, type Lit, type LitName } from '../../early/first-gas-view';
import { closeOf, youngRow, type CloseMade, type CloseName } from '../../early/young-view';
import type { Jobs } from '../../engine/jobs';
import filmWgsl from '../../shaders/photometric/early-film.wgsl?raw';
import noiseWgsl from '../../shaders/photometric/early-noise.wgsl?raw';
import gasWgsl from '../../shaders/photometric/first-gas.wgsl?raw';
import youngWgsl from '../../shaders/photometric/young.wgsl?raw';
import { retire } from './retired';

export const EARLY_CODE = { gas: noiseWgsl + gasWgsl + filmWgsl, young: noiseWgsl + youngWgsl + filmWgsl } as const;
export type EarlyName = LitName | CloseName;
/** Seen from further and further off, over what is already there: how much of its width the screen shows, and the share of its light. */
export interface Away { zoom: number; share: number }
const STRIP = 16, STRIPS = 4, PACE = 1280, MARCHES = 3, POINTS = 16, SHAPE = 16 / 9;
/** Light over light, as film sees it: what is there shows through where the new is dark. */
const OVER: GPUBlendState = { color: { srcFactor: 'one', dstFactor: 'one-minus-src', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'zero', operation: 'add' } };
interface Tone { exposure: number; depth: number; halo: number }
/** One picture as the class needs it, whichever its march. */
interface Drawing { kind: keyof typeof EARLY_CODE; buffers: GPUBuffer[]; row(w: number, h: number, first: number): Float32Array<ArrayBuffer>; behind: readonly number[][]; before?: readonly number[][]; stars: readonly number[][]; tone: Tone }
export class FirstGas {
  private readonly modules = new Map<string, GPUShaderModule>(); private readonly pipes = new Map<string, GPUComputePipeline>(); private readonly tones = new Map<string, GPURenderPipeline>();
  private readonly uniform: GPUBuffer; private readonly tone: GPUBuffer; private made?: Drawing; private picture?: GPUTexture; private aside: GPUTexture[] = []; private row = 0; private name?: EarlyName;
  pending = false;
  constructor(private readonly device: GPUDevice) {
    this.uniform = device.createBuffer({ label: 'first gas: view', size: PACE * STRIPS, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); this.tone = device.createBuffer({ label: 'first gas: tone', size: 48 + 32 * POINTS, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  }
  private module(kind: Drawing['kind']): GPUShaderModule { let m = this.modules.get(kind); if (!m) this.modules.set(kind, m = this.device.createShaderModule({ label: `first gas, ${kind}`, code: EARLY_CODE[kind] })); return m; }
  get held(): number { return (this.made?.buffers.reduce((a, b) => a + b.size, 0) ?? 0) + (this.picture ? 8 * this.picture.width * this.picture.height : 0) + this.aside.reduce((a, t) => a + 16 * t.width * t.height, 0); }
  private clear(): void { retire(this.device, ...this.aside); this.aside = []; }
  private drop(): void { retire(this.device, ...this.made?.buffers ?? [], this.picture); this.clear(); this.made = undefined; this.picture = undefined; this.row = 0; }
  destroy(): void { this.drop(); retire(this.device, this.uniform, this.tone); }
  private drawing(name: EarlyName, m: { gas: Float32Array<ArrayBuffer>; front: Float32Array<ArrayBuffer> } | CloseMade): Drawing {
    if ('gas' in m && isLit(name)) {
      const put = (label: string, v: Float32Array<ArrayBuffer>) => { const b = this.device.createBuffer({ label: `first gas: ${label}`, size: v.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); this.device.queue.writeBuffer(b, 0, v); return b; }, l: Lit = LIT[name];
      return { kind: 'gas', buffers: [put('block', m.gas), put('front', m.front)], row: (w, h, first) => Float32Array.from(Array.from({ length: MARCHES }, (_, k) => marchRow(l, l.marches[k], w, h, first)).flat()), behind: behindOf(name), stars: starsOf(name), tone: l };
    }
    // The brightest points shine with their glare, the rest are drawn into the picture.
    const { row, points } = m as CloseMade, all = Array.from({ length: points.length / 5 }, (_, i) => Array.from(points.subarray(5 * i, 5 * i + 5))).sort((a, b) => b[2]! + b[3]! + b[4]! - a[2]! - a[3]! - a[4]!), c = closeOf(name as CloseName), home = name === 'home';
    return { kind: 'young', buffers: [], row: (w, h, first) => youngRow(row, w, h, first), behind: c.behind, before: all.slice(home ? 0 : POINTS).map(([x, y, r, g, b]) => [x!, y!, .4 / 1600, 1, 0, r!, g!, b!]), stars: home ? [] : all.slice(0, POINTS), tone: { exposure: 1, depth: 1.35, halo: .02 } };
  }
  update(jobs: Jobs, seed: number, name: EarlyName, width: number, height: number, whole: boolean): void {
    if (name !== this.name) { this.drop(); this.name = name; }
    if (!this.made) {
      const key = isLit(name) ? jobs.ask(WEB, 'lit', { seed, name }, 100) : jobs.ask(WEB, 'young', { name }, 100); jobs.begin(WEB);
      for (const d of jobs.take<Parameters<FirstGas['drawing']>[1]>(WEB, Infinity)) if (d.key === key) { this.made = this.drawing(name, d.made); this.row = 0; }
      this.pending = !jobs.hopeless(key);
      if (!this.made) return;
    }
    // home is looked at closer than the whole of its picture: made in full
    const part = name === 'home' ? 1 : 2, w = Math.ceil(width / part), h = Math.ceil(height / part), D = this.made, fit = (l: readonly number[][]) => l.map(([x, y, ...rest]) => [x!, .5 + (y! - .5) * w / h / SHAPE, ...rest]);
    if (this.picture?.width !== w || this.picture.height !== h) { retire(this.device, this.picture); this.clear(); this.row = 0; this.picture = this.device.createTexture({ label: 'first gas: picture', size: [w, h], format: 'rgba16float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }); }
    if (this.row < h && !this.aside.length) this.aside = [D.behind, ...D.before ? [D.before] : []].map(list => {
      // The gas can do without; the galaxy reads both.
      const v = stamped(fit(list), w, h) ?? (D.kind === 'young' ? new Float32Array(4 * w * h) : null), size = v ? [w, h] : [1, 1], t = this.device.createTexture({ label: 'first gas: aside', size, format: 'rgba32float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
      this.device.queue.writeTexture({ texture: t }, v ?? new Float32Array(4), { bytesPerRow: 16 * size[0]! }, size); return t;
    });
    let pipe = this.pipes.get(D.kind); if (!pipe) this.pipes.set(D.kind, pipe = this.device.createComputePipeline({ label: `first gas, ${D.kind}`, layout: 'auto', compute: { module: this.module(D.kind), entryPoint: `cs_${D.kind}` } }));
    const to = this.picture.createView();
    while (this.row < h) {
      for (let i = 0; i < STRIPS * part / 2 && this.row < h; i++, this.row += STRIP) {
        const f = D.row(w, h, this.row); this.device.queue.writeBuffer(this.uniform, i * PACE, f);
        const view = { buffer: this.uniform, offset: i * PACE, size: f.byteLength }, bound: GPUBindingResource[] = D.kind === 'gas' ? [view, ...D.buffers.map(buffer => ({ buffer })), to, this.aside[0]!.createView()] : [view, to, ...this.aside.map(t => t.createView())];
        const e = this.device.createCommandEncoder({ label: 'first gas' }), p = e.beginComputePass({ label: 'first gas' }); p.setPipeline(pipe);
        p.setBindGroup(0, this.device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: bound.map((resource, binding) => ({ binding, resource })) }));
        p.dispatchWorkgroups(Math.ceil(w / 8), STRIP / 8); p.end(); this.device.queue.submit([e.finish()]);
      }
      if (!whole) break;
    }
    this.pending = this.row < h;
    if (!this.pending) this.clear();
  }
  encode(enc: GPUCommandEncoder, target: GPUTextureView, format: GPUTextureFormat, width: number, height: number, away?: Away | null): void {
    if (!this.picture || !this.made || this.pending) return;
    const { kind, tone: l, stars } = this.made, key = `${kind} ${format}${away ? ' over' : ''}`; let pipe = this.tones.get(key);
    if (!pipe) this.tones.set(key, pipe = this.device.createRenderPipeline({ label: 'first gas tone', layout: 'auto', vertex: { module: this.module(kind), entryPoint: 'vs_full' }, fragment: { module: this.module(kind), entryPoint: 'fs_gas', targets: [{ format, ...away && { blend: OVER } }] } }));
    // The exposure of the old picture. The view never changes, so neither does it.
    const n = Math.min(stars.length, POINTS), t = new Float32Array(12 + 8 * POINTS); t.set([width, height, l.exposure, l.depth, l.halo, HALO, n, 1600, away?.zoom ?? 1, away?.share ?? 1, Number(!!away)]); stars.slice(0, n).forEach(([x, y, r, g, b], i) => t.set([x!, .5 + (y! - .5) * width / height / SHAPE, 0, 0, r!, g!, b!, 0], 12 + 8 * i));
    this.device.queue.writeBuffer(this.tone, 0, t);
    const p = enc.beginRenderPass({ label: 'first gas tone', colorAttachments: [{ view: target, loadOp: 'load', storeOp: 'store' }] }); p.setPipeline(pipe);
    p.setBindGroup(1, this.device.createBindGroup({ layout: pipe.getBindGroupLayout(1), entries: [{ binding: 0, resource: this.picture.createView() }, { binding: 1, resource: { buffer: this.tone } }] })); p.draw(3); p.end();
  }
}

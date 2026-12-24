/**
 * The drawn stage: takes the finished picture and puts the same scene on paper by hand (docs/drawn-modes.md). It is made when a drawn mode is first chosen.
 * Without one nothing here runs, and the picture goes straight to the canvas as before.
 */
import common from '../../shaders/photometric/drawn/common.wgsl?raw';
import cellsWgsl from '../../shaders/photometric/drawn/cells.wgsl?raw';
import marksWgsl from '../../shaders/photometric/drawn/marks.wgsl?raw';
import pageWgsl from '../../shaders/photometric/drawn/page.wgsl?raw';
import { cameraEye, cameraFocalPx, cameraFrame, cameraRotationMatrix, type CameraState } from '../../rosse-core/camera';
import { resolveWgslModule } from '../gpu/wgsl-modules';
import type { ProceduralGalaxyParams } from '../types';
import type { DrawnScene, Strand } from './anchors';
import { cellOf, penOf } from './draw';
import { dryFor } from './dry';
import { Hand, type HandData } from './grow';
import { KeyPart, Softener } from './key';
import { WashPart } from './washes';
import { OilPart, oilRecords, skyRecords } from './oil';
import { MODES, toothOf, type ModeId } from './paper';
import type { AnchorRequest } from './worker';

export interface DrawnSettings { mode: ModeId; pen?: number; colour?: boolean; /** Share of the owner's own dots; the rest are grown from the learned hand. */ own?: number; wobble?: number }
export const DRAWN = { pen: 1, own: .35, wobble: 1, anchors: 160000, layers: 256, stars: 160 } as const;
export const drawnShader = (file: 'cells' | 'marks' | 'page') => resolveWgslModule(file + '.wgsl', { 'common.wgsl': common, 'cells.wgsl': cellsWgsl, 'marks.wgsl': marksWgsl, 'page.wgsl': pageWgsl });
const FLOATS = 48 + 60;

/** The uniform of common.wgsl. */
export function drawnUniform(camera: CameraState, s: DrawnSettings, w: number, h: number, anchors: number, rows: number, paper: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(FLOATS), r = cameraRotationMatrix(camera), f = cameraFrame(camera), eye = cameraEye(camera), m = MODES[s.mode], dry = dryFor(s.mode), dpr = Math.max(1, h / 1000), pen = (s.pen ?? DRAWN.pen) * penOf(h), cell = cellOf(penOf(h));
  out.set([r[0]!, r[1]!, r[2]!, .5 * w, r[3]!, r[4]!, r[5]!, .5 * h, r[6]!, r[7]!, r[8]!, f.shift, ...f.origin, cameraFocalPx(camera)]); out.set([w, h, cell, pen], 16);
  new Uint32Array(out.buffer).set([Math.ceil(w / cell) + 1, Math.ceil(h / cell) + 1, anchors, Number(s.colour ?? m.colour)], 20);
  out.set([Math.max(.5, Math.hypot(...eye)), s.own ?? DRAWN.own, camera.nearClip ?? .012, rows, ...m.ink, dry?.tooth ?? 0, ...m.field, Number(m.blend === 'soft-light'), m.grain, m.vignette, paper / (512 * dpr), s.wobble ?? DRAWN.wobble, dry?.most ?? 1, dry?.dust ?? 0, (dry?.rub ?? 0) * penOf(h), dry?.soft ?? 1, s.mode === 'wash' ? .75 : dry?.press ?? 1, Math.min(w, h) / 560 * (s.pen ?? DRAWN.pen), s.mode === 'pencil' ? 2 : 1, Number(s.mode === 'wash')], 24); m.inks.forEach((c, i) => out.set(c, 48 + 4 * i)); return out;
}

/** The pen's lines as pieces the card can place: weight and sidestep along them come from the hand, in line widths. */
export function lineRows(scene: DrawnScene, hand: Hand, scale: number): Float32Array<ArrayBuffer> {
  const out: number[] = []; for (const s of scene.strands) { const n = s.at.length / 3, at = (i: number) => { const j = 3 * Math.min(n - 1, Math.max(0, i)); return [s.at[j]!, s.at[j + 1]!, s.at[j + 2]!]; }, flat: number[] = [0, 0]; let run = 0; for (let i = 1; i < n; i++) { const a = at(i - 1), b = at(i); run += scale * Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!); flat.push(run, 0); }
    const h = hand.stroke(flat, 2.2 * s.weight, s.id), wide = 2.2 * s.weight; for (let i = 0; i + 1 < n; i++) out.push(...at(i), h.w[i]! / wide, ...at(i + 1), h.w[i + 1]! / wide, ...at(i - 1), s.order, ...at(i + 2), s.weight, h.y[i]! / wide, h.y[i + 1]! / wide, 1, 0, 0, 0, 0, 0); }
  return Float32Array.from(out);
}
/** Ribbons for the side of the stick: 24 numbers a piece, as for lines; the last four are the stroke's middle, and whether it is the disc's glow. */
export function sideRows(list: Strand[]): Float32Array<ArrayBuffer> {
  const n = list.reduce((s, b) => s + b.at.length / 3 - 1, 0), out = new Float32Array(new ArrayBuffer(96 * n)), u = new Uint32Array(out.buffer); let o = 0;
  for (const s of list) { const m = s.at.length / 3, at = (i: number) => { const j = 3 * Math.min(m - 1, Math.max(0, i)); return s.at.subarray(j, j + 3); }, wide = (i: number) => .72 + .28 * Math.min(1, 8 * Math.min(i, m - 1 - i) / (m - 1)); for (let i = 0; i + 1 < m; i++) { out.set([...at(i), wide(i), ...at(i + 1), wide(i + 1), ...at(i - 1), s.order, ...at(i + 2), s.weight, i / (m - 1), (i + 1) / (m - 1), 0, s.lane ? .34 : .42, ...at(m >> 1), Number(s.lane)], o); u[o + 18] = s.id; o += 24; } } return out;
}
/** Rows of grown dots, small to large; the first ones also say how much of its cell each of the owner's dots fills. */
export function blotRows(data: HandData, fill: number[]): Float32Array<ArrayBuffer> { const d = [...data.dots].sort((a, b) => a.size - b.size), n = Math.max(d.length, fill.length), out = new Float32Array(16 * n + 12); for (let i = 0; i < n; i++) { const r = d[Math.min(i, d.length - 1)]!; out.set([...r.waves.flat(), r.mean, 0, r.size, fill[i] ?? 1], 16 * i); } for (let i = 0; i < 12; i++) out[16 * n + i] = d.reduce((s, r) => s + r.waves[i >> 1]![i & 1]!, 0) / d.length; return out; }

async function picture(url: string): Promise<ImageData> { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = new OffscreenCanvas(b.width, b.height).getContext('2d', { willReadFrequently: true })!; c.drawImage(b, 0, 0); return c.getImageData(0, 0, b.width, b.height); }

export class DrawnStage {
  private readonly uniform: GPUBuffer; private readonly pipes: Record<'wanted' | 'offered' | 'cutoff', GPUComputePipeline>; private readonly dot: GPURenderPipeline; private readonly line: GPURenderPipeline; private readonly band: GPURenderPipeline; private page?: { format: GPUTextureFormat; pipe: GPURenderPipeline };
  private readonly linear: GPUSampler; private seen?: GPUTexture; private ink?: GPUTexture; private cells: GPUBuffer[] = []; private anchors?: GPUBuffer; private lines?: GPUBuffer; private blots?: GPUBuffer; private art?: { dots: GPUTexture; stars: GPUTexture; paper: GPUTexture; fill: number[]; hand: HandData; count: [number, number] };
  private groups?: { cells: GPUBindGroup[]; dot: GPUBindGroup; line: GPUBindGroup; page: GPUBindGroup }; private oil?: OilPart; private wash?: WashPart; private softener?: Softener; private keyed?: KeyPart; private bands?: GPUBuffer; private bandCount = 0; private bandGroup?: GPUBindGroup; private bare = 0; private scene?: DrawnScene; private worker?: Worker; private key = ''; private asked = ''; private count = 0; private segments = 0; private rows = 0; private gone = false; private failed = false;

  constructor(private readonly device: GPUDevice, private readonly base: string) {
    const mod = (f: 'cells' | 'marks' | 'page') => device.createShaderModule({ code: drawnShader(f), label: 'drawn ' + f }), c = mod('cells'), m = mod('marks'), pipe = (entryPoint: string) => device.createComputePipeline({ label: 'drawn ' + entryPoint, layout: 'auto', compute: { module: c, entryPoint } });
    this.uniform = device.createBuffer({ label: 'drawn', size: 4 * FLOATS, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); this.pipes = { wanted: pipe('wanted'), offered: pipe('offered'), cutoff: pipe('cutoff') }; this.linear = device.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear' });
    const draw = (vs: string, fs: string, op: GPUBlendOperation) => { const part: GPUBlendComponent = op === 'max' ? { operation: 'max', srcFactor: 'one', dstFactor: 'one' } : { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }; return device.createRenderPipeline({ label: 'drawn ' + vs, layout: 'auto', vertex: { module: m, entryPoint: vs }, fragment: { module: m, entryPoint: fs, targets: [{ format: 'rgba16float', blend: { color: part, alpha: part } }] }, primitive: { topology: 'triangle-strip' } }); };
    this.line = draw('vs_line', 'fs_line', 'max'); this.dot = draw('vs_dot', 'fs_dot', 'add'); this.band = draw('vs_band', 'fs_band', 'add'); this.load().catch(e => { this.failed = true; console.warn('Drawn modes: drawings failed to load.', e); });
  }

  private async load() {
    const at = `${this.base}drawn/`, meta = async (n: string) => (await fetch(at + n + '.json')).json(), [dots, stars, paper, dm, sm, hand] = await Promise.all([picture(at + 'dots.png'), picture(at + 'stars.png'), picture(at + 'paper.png'), meta('dots'), meta('stars'), meta('hand') as Promise<HandData>]); if (this.gone) return;
    const array = (img: ImageData, m: { w: number; h: number; cols: number; n: number }, most: number) => { const n = Math.min(m.n, most), levels = Math.floor(Math.log2(Math.min(m.w, m.h))), t = this.device.createTexture({ label: 'drawn marks', size: [m.w, m.h, n], format: 'r8unorm', mipLevelCount: levels, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
      for (let i = 0; i < n; i++) { let w = m.w, h = m.h, a = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = img.data[4 * ((Math.floor(i / m.cols) * h + y) * img.width + i % m.cols * w + x)]!; for (let l = 0; l < levels; l++) { this.device.queue.writeTexture({ texture: t, mipLevel: l, origin: [0, 0, i] }, a, { bytesPerRow: w }, [w, h, 1]); const W = w >> 1, H = h >> 1, b = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = 2 * y * w + 2 * x; b[y * W + x] = (a[o]! + a[o + 1]! + a[o + w]! + a[o + w + 1]! + 2) >> 2; } a = b; w = W; h = H; } } return [t, n] as const; };
    const [dt, dn] = array(dots, dm, DRAWN.layers), [st, sn] = array(stars, sm, DRAWN.stars), tooth = toothOf(paper.width, 3); for (let i = 0; i < tooth.length; i++) paper.data[4 * i + 3] = Math.round(255 * tooth[i]!);
    const pt = this.device.createTexture({ label: 'drawn paper', size: [paper.width, paper.height], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }); this.device.queue.writeTexture({ texture: pt }, paper.data, { bytesPerRow: 4 * paper.width }, [paper.width, paper.height]);
    this.art = { dots: dt, stars: st, paper: pt, fill: (dm.extent as number[]).slice(0, dn).map((e, i) => Math.min(1, e * 4 * (dm.scale[i] ?? 1) / dm.w)), hand, count: [dn, sn] }; const rows = blotRows(hand, this.art.fill); this.rows = hand.dots.length; this.blots = this.buffer('drawn hand', rows); this.groups = undefined;
  }
  private buffer(label: string, data: Float32Array<ArrayBuffer>) { const b = this.device.createBuffer({ label, size: Math.max(96, data.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); this.device.queue.writeBuffer(b, 0, data); return b; }

  /** Still making something it needs: draw again soon. */
  get waiting() { return !this.gone && !this.failed && (!this.art || this.asked !== this.key); }
  /** Asks for this galaxy's anchors if they are not here. True when there is something to draw with; an old galaxy's marks serve until the new ones come. */
  prepare(key: string, params: ProceduralGalaxyParams): boolean { this.want(key, params); return !!this.art && !!this.anchors; }
  private want(key: string, params: ProceduralGalaxyParams) {
    if (key === this.asked || !this.art) return; this.asked = key; this.worker?.terminate(); const w = this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }: MessageEvent<{ key: string; scene: DrawnScene }>) => { if (data.key !== this.asked || this.gone) return; w.terminate(); this.worker = undefined; this.take(data.key, data.scene); };
    w.onerror = e => { e.preventDefault(); console.warn('Drawn modes: anchors failed.', e.message); this.failed = true; w.terminate(); };
    w.postMessage({ key, params: structuredClone(params), count: DRAWN.anchors, dots: this.art.count[0], stars: this.art.count[1] } satisfies AnchorRequest);
  }
  /** Anchors onto the card. */
  take(key: string, scene: DrawnScene) {
    const a = scene.anchors, f = new Float32Array(new ArrayBuffer(32 * Math.max(1, a.n))), u = new Uint32Array(f.buffer); for (let i = 0; i < a.n; i++) { f.set([a.x[i]!, a.y[i]!, a.z[i]!, a.rank[i]!], 8 * i); u.set([a.id[i]!, (a.heat[i]! & 15) | (a.big[i] ? 16 : 0) | scene.face[i]! << 8 | scene.star[i]! << 18], 8 * i + 4); }
    const l = lineRows(scene, new Hand(this.art!.hand), 160); this.anchors?.destroy(); this.lines?.destroy(); this.anchors = this.buffer('drawn anchors', f); this.lines = this.buffer('drawn lines', l); this.count = a.n; this.scene = scene; this.oil?.destroy(); this.oil = undefined; this.segments = l.length / 24; this.bare = scene.strands.reduce((n, s) => n + (s.mass ? 0 : s.at.length / 3 - 1), 0); const b = sideRows(scene.sides); this.bands?.destroy(); this.bands = this.buffer('drawn sides', b); this.bandCount = b.length / 24; this.bandGroup = undefined; this.key = key; this.groups = undefined;
  }

  /** Where the picture goes instead of the canvas. */
  picture(w: number, h: number, format: GPUTextureFormat): GPUTextureView {
    if (this.seen?.width !== w || this.seen.height !== h || this.seen.format !== format) { this.seen?.destroy(); this.ink?.destroy(); const make = (label: string, f: GPUTextureFormat) => this.device.createTexture({ label, size: [w, h], format: f, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }); this.seen = make('drawn picture', format); this.ink = make('drawn ink', 'rgba16float'); this.groups = undefined; this.bandGroup = undefined; }
    return this.seen!.createView();
  }

  /** The picture keyed for paper (key.wgsl): every medium works from it. */
  private forPaint(enc: GPUCommandEncoder) { this.softener ??= new Softener(this.device); return (this.keyed ??= new KeyPart(this.device, this.softener)).encode(enc, this.seen!); }
  private lay(enc: GPUCommandEncoder, seen: GPUTexture, target: GPUTextureView, format: GPUTextureFormat) { (this.wash ??= new WashPart(this.device, this.uniform, this.art!.paper, this.softener!)).encode(enc, seen, this.ink!, target, format); }

  private bind(cells: number, seen: GPUTexture) {
    if (this.groups) return; const d = this.device, a = this.art!, b = (binding: number, buffer: GPUBuffer) => ({ binding, resource: { buffer } }), t = (binding: number, x: GPUTexture, dimension?: GPUTextureViewDimension) => ({ binding, resource: x.createView(dimension && { dimension }) }); for (const c of this.cells) c.destroy(); this.cells = [0, 1, 2].map(i => d.createBuffer({ label: 'drawn cells ' + i, size: 4 * cells, usage: GPUBufferUsage.STORAGE }));
    const g = (p: GPUComputePipeline | GPURenderPipeline, entries: GPUBindGroupEntry[]) => d.createBindGroup({ layout: p.getBindGroupLayout(0), entries }), [want, have, cut] = this.cells as [GPUBuffer, GPUBuffer, GPUBuffer], u = b(0, this.uniform);
    this.groups = { cells: [g(this.pipes.wanted, [u, t(1, seen), b(3, want), b(4, have)]), g(this.pipes.offered, [u, b(2, this.anchors!), b(4, have)]), g(this.pipes.cutoff, [u, b(3, want), b(4, have), b(5, cut)])], dot: g(this.dot, [u, b(1, this.anchors!), b(2, cut), b(3, this.blots!), t(4, a.dots, '2d-array'), t(5, a.stars, '2d-array'), t(8, seen), { binding: 6, resource: this.linear }]), line: g(this.line, [u, b(2, cut), b(7, this.lines!)]), page: g(this.page!.pipe, [u, t(1, this.ink!), t(2, a.paper)]) };
  }

  /** Reads the picture, puts the marks down and lays them on paper into `target`. Only after `prepare` said yes and `picture` was drawn into. */
  encode(enc: GPUCommandEncoder, target: GPUTextureView, format: GPUTextureFormat, camera: CameraState, s: DrawnSettings): void {
    const d = this.device, art = this.art!, w = this.seen!.width, h = this.seen!.height;
    if (this.page?.format !== format) { const module = d.createShaderModule({ code: drawnShader('page'), label: 'drawn page' }); this.page = { format, pipe: d.createRenderPipeline({ label: 'drawn page', layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format }] } }) }; this.groups = undefined; }
    const u = drawnUniform(camera, s, w, h, this.count, this.rows, art.paper.width), n = new Uint32Array(u.buffer, 80, 3), nx = n[0]!, ny = n[1]!; d.queue.writeBuffer(this.uniform, 0, u);
    if (s.mode === 'oil') { if (!this.oil) { this.oil = new OilPart(d, this.uniform); this.oil.take(this.scene!.oil ?? oilRecords(this.scene!.anchors)); } this.oil.encode(enc, this.forPaint(enc), target, format, nx, ny, skyRecords([...u.subarray(0, 3), ...u.subarray(4, 7), ...u.subarray(8, 11)], u[15]!, u[3]!, u[7]!, w, h, u[45]!), u[45]!); return; }
    if (s.mode === 'watercolour') { this.lay(enc, this.forPaint(enc), target, format); return; }
    const seen = this.forPaint(enc); this.bind(nx * ny, seen); const pencil = s.mode === 'wash', stick = !pencil && !!dryFor(s.mode) && this.bandCount > 0;
    if (stick) this.bandGroup ??= d.createBindGroup({ layout: this.band.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.uniform } }, { binding: 7, resource: { buffer: this.bands! } }, { binding: 8, resource: seen.createView() }] }); const g = this.groups!, c = enc.beginComputePass({ label: 'drawn cells' });
    [this.pipes.wanted, this.pipes.offered, this.pipes.cutoff].forEach((p, i) => { c.setPipeline(p); c.setBindGroup(0, g.cells[i]!); if (i === 1) c.dispatchWorkgroups(Math.ceil(this.count / 64)); else c.dispatchWorkgroups(Math.ceil(nx / 8), Math.ceil(ny / 8)); }); c.end();
    const m = enc.beginRenderPass({ label: 'drawn marks', colorAttachments: [{ view: this.ink!.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] }); if (stick) { m.setPipeline(this.band); m.setBindGroup(0, this.bandGroup!); m.draw(4, this.bandCount); } const segments = pencil ? this.bare : this.segments; if (segments) { m.setPipeline(this.line); m.setBindGroup(0, g.line); m.draw(4, segments); } if (!pencil) { m.setPipeline(this.dot); m.setBindGroup(0, g.dot); m.draw(4, this.count); } m.end();
    if (pencil) { this.lay(enc, seen, target, format); return; }
    const p = enc.beginRenderPass({ label: 'drawn page', colorAttachments: [{ view: target, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] }); p.setPipeline(this.page.pipe); p.setBindGroup(0, g.page); p.draw(3); p.end();
  }
  destroy() { this.gone = true; this.oil?.destroy(); this.wash?.destroy(); this.keyed?.destroy(); this.bands?.destroy(); this.worker?.terminate(); for (const r of [this.uniform, this.seen, this.ink, this.anchors, this.lines, this.blots, this.art?.dots, this.art?.stars, this.art?.paper, ...this.cells]) r?.destroy(); }
}

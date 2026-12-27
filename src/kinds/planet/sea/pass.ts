// The sea's passes: waves by Fourier transform, patches, foam, a mesh near the eye, light. The plan comes from a worker once per sea state.
import { computePipeline } from '../../../engine/gpu/pipelines';
import type { V3 } from '../data';
export interface SeaBandPlan { L: number; k0: number; S: number; quick: number; up: number; side: number; /** direction of a swell, rad, or -99 */ swell: number; seed: number }
export interface SeaPlan { n: number; bands: SeaBandPlan[]; foamBands: number; /** complex amplitudes, bands x n x n x 2 */ amp: Float32Array; /** strength by wind 0..70 m/s in halves, a row a band, then the tail */ table: Float32Array; /** how the patches of every band lie, bands x 256 x 256 x 4: turn, shift, mirrored */ lie: Float32Array;
  Hs: number; depth: number; along: number; choppy: number; g: number; tension: number; index: number; water: V3; soak: V3; bubble: V3; foam: { on: boolean; sg: number; streak: number; dir: number; n: number; levels: [number, number, number][] };
  wind: { n: number; levels: [number, number, number][]; /** two layers a level, rgba16f */ data: Uint16Array }; R: number }
/** What the sky gives the sea: a dome with mips, haze, cloud shadow. In the engine these come from the air table and the cloud march. */
export interface SeaSky { dome: { w: number; h: number; mips: Uint16Array[] }; haze: { w: number; h: number; data: Uint16Array; reach: number }; share: { n: number; data: Uint16Array; mean: number }; sun: V3; sky: V3; radius: number; star: V3 }
export interface SeaCamera { z: number; f: V3; r: V3; u: V3; /** rad a pixel */ px: number }
export type SeaSources = Record<'sea-patch' | 'sea-fft' | 'sea-mips' | 'sea-foam' | 'sea-mesh' | 'sea-light', string>;
const BYTES = 13 * 16 + 8 * 16 + 8 * 32 + 16, SPACING = 3;

export class SeaRender {
  readonly out: GPUTexture; bytes = 0; private u: GPUBuffer; private uni = new ArrayBuffer(BYTES); private t: Record<string, GPUTexture> = {}; private b: Record<string, GPUBuffer> = {}; private pipes: Record<string, GPUComputePipeline> = {}; private mesh!: GPURenderPipeline; private bind: Record<string, GPUBindGroup[]> = {}; private mips: GPUBindGroup[] = []; private readers: GPUBindGroupLayout[] = []; private read: GPUBindGroup | null = null; private rows = 0; triangles = 0;
  static async create(dev: GPUDevice, src: SeaSources, plan: SeaPlan, sky: SeaSky, w: number, h: number, spacing = SPACING, /** Waves alone, for a caller that draws the water itself (kinds/planet/living/pass.ts): `tiles` is what it reads. */ part = false, /** Squares more behind them, for what that caller lays there. */ more = 0) { const s = new SeaRender(dev, plan, sky, w, h, spacing, part, more); await s.build(src); return s; }
  private constructor(private dev: GPUDevice, readonly p: SeaPlan, private sky: SeaSky, private w: number, private h: number, private spacing: number, private part: boolean, more: number) {
    const S = GPUTextureUsage.TEXTURE_BINDING, W = GPUTextureUsage.STORAGE_BINDING, D = GPUTextureUsage.COPY_DST, B = GPUBufferUsage, N = p.bands.length, levels = Math.log2(p.n) - 2, size = (f: string) => (f === 'rgba16float' || f === 'rg32float' ? 8 : 4);
    const make = (label: string, format: GPUTextureFormat, s: [number, number, number], usage: number, mipLevelCount = 1) => { for (let m = 0; m < mipLevelCount; m++) this.bytes += (s[0] >> m) * (s[1] >> m) * s[2] * size(format); return dev.createTexture({ label, format, size: s, usage, mipLevelCount }); };
    this.t = { /** Of each band: its movement, then of each its slope, then of each its spread; last four squares of the sky's dome (`mirror`). */ tiles: make('sea tiles', 'rgba16float', [p.n, p.n, 3 * N + (part ? 4 + more : 0)], S | W | D, levels), patch: make('sea patches', 'rgba16float', [256, 256, N], S | W), fold: make('sea fold', 'r32float', [p.foam.n, p.foam.n, Math.max(p.foam.levels.length, 1)], S | W), wind: make('sea wind', 'rgba16float', [p.wind.n, p.wind.n, 2 * p.wind.levels.length], S | D),
      dome: make('sea dome', 'rgba16float', [sky.dome.w, sky.dome.h, 1], S | D, sky.dome.mips.length), haze: make('sea haze', 'rgba16float', [sky.haze.w, sky.haze.h, 2], S | D), share: make('sea shade', 'rgba16float', [sky.share.n, sky.share.n, 1], S | D), rest: make('sea rest place', 'rg32float', [w, h, 1], S | GPUTextureUsage.RENDER_ATTACHMENT), depth: make('sea depth', 'depth32float', [w, h, 1], GPUTextureUsage.RENDER_ATTACHMENT) };
    this.out = make('sea light', 'rgba16float', [w, h, 1], S | W | GPUTextureUsage.COPY_SRC); const put = (t: GPUTexture, d: Uint16Array, m = 0) => dev.queue.writeTexture({ texture: t, mipLevel: m }, d as Uint16Array<ArrayBuffer>, { bytesPerRow: (t.width >> m) * 8, rowsPerImage: t.height >> m }, [t.width >> m, t.height >> m, t.depthOrArrayLayers]);
    put(this.t.wind!, p.wind.data); sky.dome.mips.forEach((d, m) => put(this.t.dome!, d, m)); put(this.t.haze!, sky.haze.data); put(this.t.share!, sky.share.data);
    const buf = (n: number, usage: number, data?: Float32Array) => { this.bytes += n; const b = dev.createBuffer({ label: 'sea table', size: n, usage: usage | B.COPY_DST }); if (data) dev.queue.writeBuffer(b, 0, data as Float32Array<ArrayBuffer>); return b; };
    this.u = buf(BYTES, B.UNIFORM); this.b = { amp: buf(p.amp.byteLength, B.STORAGE, p.amp), half: buf(N * p.n * p.n * 32, B.STORAGE), table: buf(p.table.byteLength, B.STORAGE, p.table), lie: buf(p.lie.byteLength, B.STORAGE, p.lie), rows: buf(8 * 8192, B.STORAGE), bins: buf(4096 * 4, B.STORAGE), level: buf(512 * 4 * 4, B.STORAGE | B.COPY_SRC), step: buf(16, B.UNIFORM) };
  }
  private async build(src: SeaSources) {
    const d = this.dev, C = GPUShaderStage.COMPUTE, V = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, t = this.t, b = this.b, levels = Math.log2(this.p.n) - 2; type E = GPUBindGroupLayoutEntry; const A = '2d-array' as const;
    const T = (binding: number, viewDimension: GPUTextureViewDimension = '2d', sampleType: GPUTextureSampleType = 'float', visibility: number = C): E => ({ binding, visibility, texture: { viewDimension, sampleType } }), O = (binding: number, format: GPUTextureFormat, viewDimension: GPUTextureViewDimension = '2d', access: GPUStorageTextureAccess = 'write-only'): E => ({ binding, visibility: C, storageTexture: { access, format, viewDimension } }), U = (binding: number, type: GPUBufferBindingType, visibility: number = C): E => ({ binding, visibility, buffer: { type } });
    const L = (entries: E[]) => d.createBindGroupLayout({ entries }), G = (layout: GPUBindGroupLayout, r: GPUBindingResource[]) => d.createBindGroup({ layout, entries: r.map((resource, binding) => ({ binding, resource })) }), v = (x: GPUTexture, o: GPUTextureViewDescriptor = {}) => x.createView(o), arr = (x: GPUTexture, m?: number) => x.createView({ dimension: A, ...(m === undefined ? {} : { baseMipLevel: m, mipLevelCount: 1 }) }), plane = (k: number, m?: number) => t.tiles!.createView({ dimension: A, baseArrayLayer: k * this.p.bands.length, arrayLayerCount: this.p.bands.length, ...(m === undefined ? {} : { baseMipLevel: m, mipLevelCount: 1 }) }), B = (buffer: GPUBuffer) => ({ buffer });
    const clamp = d.createSampler({ minFilter: 'linear', magFilter: 'linear' }), tile = d.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: 16 }), vis = C | V;
    const l0 = L([U(0, 'uniform', vis), { binding: 1, visibility: vis, sampler: { type: 'filtering' } }, { binding: 2, visibility: vis, sampler: { type: 'filtering' } }, T(3, A, 'float', vis), U(4, 'read-only-storage', vis)]), g0 = G(l0, [B(this.u), clamp, tile, arr(t.wind!), B(b.table!)]);
    const lRead = L([0, 1, 2, 3].map(i => T(i, A))), gRead = G(lRead, [arr(t.patch!), plane(0), plane(1), plane(2)]), lMesh = L([...[0, 1, 2, 3].map(i => T(i, A, 'float', V)), U(4, 'read-only-storage', V)]), gMesh = G(lMesh, [...[arr(t.patch!), plane(0), plane(1), plane(2)], B(b.rows!)]);
    this.readers = [l0, lRead]; this.read = gRead;
    const lPatch = L([O(0, 'rgba16float', A), U(1, 'read-only-storage')]), lFft = L([U(0, 'read-only-storage'), U(1, 'storage'), O(2, 'rgba16float', A), O(3, 'rgba16float', A), O(4, 'rgba16float', A)]), lMips = L([T(0, A), T(1, A), T(2, A), O(3, 'rgba16float', A), O(4, 'rgba16float', A), O(5, 'rgba16float', A)]), lFoam = L([O(0, 'r32float', A, 'read-write'), U(1, 'storage'), U(2, 'storage'), U(3, 'uniform')]);
    const lLight = L([T(0, '2d', 'unfilterable-float'), T(1, A, 'unfilterable-float'), U(2, 'read-only-storage'), T(3), T(4, A), T(5), O(6, 'rgba16float')]);
    const mod = (n: keyof SeaSources) => d.createShaderModule({ label: n, code: src[n] }), pipe = async (id: string, module: GPUShaderModule, entryPoint: string, bgl: GPUBindGroupLayout[], constants?: Record<string, number>) => { this.pipes[id] = await computePipeline(d, `sea ${id}`, { label: id, layout: d.createPipelineLayout({ bindGroupLayouts: bgl }), compute: { module, entryPoint, ...(constants ? { constants } : {}) } }); };
    const fft = mod('sea-fft'), foam = this.part ? fft : mod('sea-foam'), K = { N: this.p.n, BITS: Math.log2(this.p.n) }, mesh = this.part ? fft : mod('sea-mesh');
    await Promise.all([pipe('patch', mod('sea-patch'), 'patches', [l0, lPatch]), pipe('rows', fft, 'rows', [l0, lFft], K), pipe('columns', fft, 'columns', [l0, lFft], K), pipe('mips', mod('sea-mips'), 'mips', [lMips]), ...this.part ? [] : [pipe('grow', foam, 'grow', [l0, lRead, lFoam]), pipe('rank', foam, 'rank', [l0, lRead, lFoam]), pipe('light', mod('sea-light'), 'light', [l0, lRead, lLight]),
      d.createRenderPipelineAsync({ label: 'sea mesh', layout: d.createPipelineLayout({ bindGroupLayouts: [l0, lMesh] }), vertex: { module: mesh, entryPoint: 'vs' }, fragment: { module: mesh, entryPoint: 'fs', targets: [{ format: 'rg32float' }] }, primitive: { topology: 'triangle-strip' }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' } }).then(p => { this.mesh = p; })]]);
    const gFft = G(lFft, [B(b.amp!), B(b.half!), plane(0, 0), plane(1, 0), plane(2, 0)]), gFoam = G(lFoam, [arr(t.fold!), B(b.bins!), B(b.level!), B(b.step!)]);
    this.bind = { patch: [g0, G(lPatch, [arr(t.patch!), B(b.lie!)])], rows: [g0, gFft], columns: [g0, gFft], grow: [g0, gRead, gFoam], rank: [g0, gRead, gFoam], mesh: [g0, gMesh], light: [g0, gRead, G(lLight, [v(t.rest!), arr(t.fold!), B(b.level!), v(t.dome!), arr(t.haze!), v(t.share!), v(this.out)])] };
    for (let m = 1; m < levels; m++) this.mips.push(G(lMips, [plane(0, m - 1), plane(1, m - 1), plane(2, m - 1), plane(0, m), plane(1, m), plane(2, m)]));
  }
  /** Rows of the mesh by distance: even in angle near by, then even in the logarithm, out to where waves pass under the horizon. */
  private lay(c: SeaCamera) {
    const { w, h, p } = this, px = c.px, R = p.R, k = this.spacing, D = 0.75 * p.Hs + 0.05, He = Math.max(c.z + 0.35 * p.Hs, 0.3), th = Math.min(Math.asin(Math.min(1, Math.max(-1, -c.f[2]))) + Math.atan(Math.hypot(w, h) * px / 2) + 0.02, 1.53), end = Math.sqrt(2 * R * Math.max(c.z, 0.5)) + Math.sqrt(2 * R * p.Hs) + 50, o: number[] = []; let d = Math.max(He / Math.tan(Math.max(th, 0.05)) - D, 0.12 * He);
    const margin = (x: number) => Math.min(D / Math.max(x - 0.7 * D, 0.35 * x) / px + 3, 0.5 * w); while (d < end && o.length < 16000) { o.push(d, margin(d)); d += Math.max(Math.min(k * px * (d * d + He * He) / He, 6 * k * d * px), 1e-3); } o.push(end, 4); return new Float32Array(o);
  }
  private wave(enc: GPUCommandEncoder, time: number, foam: { dt: number; first: boolean } | null, step?: (n: string) => GPUComputePassTimestampWrites | undefined) {
    const p = this.p, N = p.bands.length, go = (id: string, x: number, y = 1, z = 1, g = this.bind[id]!) => { const c = enc.beginComputePass({ label: `sea ${id}`, timestampWrites: step?.(`sea ${id}`) } as GPUComputePassDescriptor); c.setPipeline(this.pipes[id]!); g.forEach((q, i) => c.setBindGroup(i, q)); c.dispatchWorkgroups(x, y, z); c.end(); }; void time;
    go('rows', p.n, N); go('columns', p.n, N); this.mips.forEach((g, i) => go('mips', Math.ceil((p.n >> i + 1) / 8), Math.ceil((p.n >> i + 1) / 8), N, [g])); if (foam) { enc.clearBuffer(this.b.bins!); const n = p.foam.n / 8, l = p.foam.levels.length; go('grow', n, n, l); go('rank', l); }
  }
  private uniform(c: SeaCamera, time: number) {
    const f = new Float32Array(this.uni), I = new Uint32Array(this.uni), p = this.p, s = this.sky, r = this.lay(c); this.rows = r.length / 2; const cols = Math.ceil(this.w * 1.1 / this.spacing) + 1; this.triangles = 2 * (this.rows - 1) * (cols - 1); this.dev.queue.writeBuffer(this.b.rows!, 0, r);
    f.set([c.z, c.px, p.R, time, ...c.f, this.w, ...c.r, cols, ...c.u, this.h, ...s.star, s.radius, ...s.sun, s.share.mean, ...s.sky, p.index, ...p.water, p.Hs, ...p.soak, p.along, ...p.bubble, Math.min(p.depth, 1e9), p.foam.sg, p.foam.streak, p.foam.dir, +(p.foam.on && p.foam.levels.length > 0), p.bands.length, p.n, p.wind.levels.length, p.foam.levels.length, s.haze.reach, p.g, p.tension, p.choppy]);
    p.wind.levels.forEach((l, i) => f.set([...l, p.foamBands], 52 + i * 4)); p.foam.levels.forEach((l, i) => f.set([...l, 0], 68 + i * 4)); p.bands.forEach((b, i) => { f.set([b.L, b.k0, b.S, b.quick, b.up, b.side, b.swell], 84 + i * 8); I[84 + i * 8 + 7] = b.seed; }); this.dev.queue.writeBuffer(this.u, 0, this.uni);
  }
  /** Foam needs its last seconds: call once before the first frame, and after a jump in time. */
  warm(c: SeaCamera, time: number, steps = 11, window = 9) { const p = this.p; if (!p.foam.on || !p.foam.levels.length) return; for (let k = steps - 1; k >= 0; k--) { this.uniform(c, time - k * window / steps); this.dev.queue.writeBuffer(this.b.step!, 0, new Float32Array([window / steps, k === steps - 1 ? 1 : 0, 0, 0])); const e = this.dev.createCommandEncoder(); if (k === steps - 1) this.patches(e); this.wave(e, time, { dt: 0, first: false }); this.dev.queue.submit([e.finish()]); } }
  private patches(e: GPUCommandEncoder) { const c = e.beginComputePass({ label: 'sea patch' }); c.setPipeline(this.pipes.patch!); this.bind.patch!.forEach((g, i) => c.setBindGroup(i, g)); c.dispatchWorkgroups(32, 32, this.p.bands.length); c.end(); }
  frame(enc: GPUCommandEncoder, c: SeaCamera, time: number, dt: number, stamps?: (pass: string) => GPUComputePassTimestampWrites | undefined) {
    this.uniform(c, time); this.dev.queue.writeBuffer(this.b.step!, 0, new Float32Array([dt, 0, 0, 0])); this.patches(enc); this.wave(enc, time, this.p.foam.on && this.p.foam.levels.length ? { dt, first: false } : null, stamps);
    const r = enc.beginRenderPass({ label: 'sea mesh', colorAttachments: [{ view: this.t.rest!.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [1e9, 1e9, 0, 0] }], depthStencilAttachment: { view: this.t.depth!.createView(), depthLoadOp: 'clear', depthClearValue: 0, depthStoreOp: 'discard' }, timestampWrites: stamps?.('sea mesh') } as GPURenderPassDescriptor);
    if (c.z < 250) { r.setPipeline(this.mesh); this.bind.mesh!.forEach((g, i) => r.setBindGroup(i, g)); r.draw(2 * (Math.ceil(this.w * 1.1 / this.spacing) + 1), this.rows - 1); } r.end();
    const l = enc.beginComputePass({ label: 'sea light', timestampWrites: stamps?.('sea light') } as GPUComputePassDescriptor); l.setPipeline(this.pipes.light!); this.bind.light!.forEach((g, i) => l.setBindGroup(i, g)); l.dispatchWorkgroups(Math.ceil(this.w / 8), Math.ceil(this.h / 8)); l.end();
  }
  /** The waves of a moment and nothing else; `wind`: another wind page, for which the patches lie another way. */
  waves(enc: GPUCommandEncoder, time: number, wind?: Uint16Array<ArrayBuffer>) {
    if (wind) this.dev.queue.writeTexture({ texture: this.t.wind! }, wind, { bytesPerRow: this.p.wind.n * 8, rowsPerImage: this.p.wind.n }, [this.p.wind.n, this.p.wind.n, 2]);
    this.uniform({ z: 1, f: [1, 0, 0], r: [0, -1, 0], u: [0, 0, 1], px: 1e-3 }, time); if (wind) this.patches(enc); this.wave(enc, time, null);
  }
  /** What a pass that reads the waves needs (kinds/planet/living/sea/foam.ts): the bind groups of sea-common.wgsl and sea-read.wgsl, with their layouts. */
  get reading() { return { layouts: this.readers, groups: this.bind.patch!.slice(0, 1).concat(this.read!) }; }
  /** The waves of another moment, its seconds in `from` at `offset`: in the same tiles, so whoever asks has the present one drawn again after. */
  moment(enc: GPUCommandEncoder, from: GPUBuffer, offset: number) { enc.copyBufferToBuffer(from, offset, this.u, 12, 4); this.wave(enc, 0, null); }
  /** First of the squares that `more` asked for. */
  get spare(): number { return 3 * this.p.bands.length + 4; }
  fits(dome: GPUTexture): boolean { const n = this.p.n; return this.part && dome.height === n && dome.width === 4 * n && dome.mipLevelCount === this.t.tiles!.mipLevelCount; }
  /** The sky that the water mirrors (kinds/weather/march/dome/index.ts), laid behind the waves as four squares, level by level. Only where it fits: tiles of 256. */
  mirror(enc: GPUCommandEncoder, dome: GPUTexture): boolean {
    const to = this.t.tiles!, n = this.p.n; if (!this.fits(dome)) return false;
    for (let m = 0; m < to.mipLevelCount; m++) for (let q = 0; q < 4; q++) enc.copyTextureToTexture({ texture: dome, mipLevel: m, origin: [q * (n >> m), 0, 0] }, { texture: to, mipLevel: m, origin: [0, 0, 3 * this.p.bands.length + q] }, [n >> m, n >> m, 1]);
    return true;
  }
  get tiles() { return { uniform: this.u, table: this.b.table!, wind: this.t.wind!, patch: this.t.patch!, tiles: this.t.tiles! }; }
  /** Fold levels by share covered, for checks. */
  get levels() { return this.b.level!; }
  destroy() { for (const t of [...Object.values(this.t), this.out]) t.destroy(); for (const b of [...Object.values(this.b), this.u]) b.destroy(); }
}

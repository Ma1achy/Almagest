// The planet's passes: air table, star depth, thin cloud march, full-size resolve, and the picture. One camera, one frame, no state on the CPU
// but the last camera. Every size and pass is listed in docs/objects/planet-speed.md.
import { computePipeline } from '../../engine/gpu/pipelines';
import { BLOCK, MEAN, PHASE, SUN, type AirData, type PageData, type V3, cross, dot, eastNorth, lin } from './data';

export interface Camera { at: V3; alt: number; fwd: V3; up: V3; fov: number; /** the picture's right and up, where the axes are not right-handed */ axes?: readonly [V3, V3] }     // at: unit direction from the planet's centre, km, body axes; fov across, rad
export interface Settings { block: number; quality: number; lightSide: number; lightSlices: number; lightPerFrame: number; shadowSteps: number; farSteps: number; /** Pixel size, km, from which whole columns replace the walk through billows. */ farFrom: number; count: boolean; /** ground comes from the solid passes */ solid: boolean; top: number; /** Pixel size the detail is chosen for, over the real one. */ footprint: number; /** Cloud alone, for a caller that has ground and air of its own (kinds/planet/living/clouds.ts): `history` and `sunDepth` are what it reads. */ part?: boolean }
export const REFERENCE: Settings = { block: 1, quality: 2, lightSide: 512, lightSlices: 32, lightPerFrame: 32, shadowSteps: 24, farSteps: 160, farFrom: 1.2, count: false, solid: false, top: 19, footprint: 1 };
export const DEFAULT: Settings = { block: 4, quality: 1, lightSide: 256, lightSlices: 24, lightPerFrame: 6, shadowSteps: 12, farSteps: 48, farFrom: 0.7, count: false, solid: false, top: 19, footprint: 1 };
export const CHEAP: Settings = { block: 4, quality: 0.6, lightSide: 192, lightSlices: 16, lightPerFrame: 2, shadowSteps: 8, farSteps: 24, farFrom: 0.45, count: false, solid: false, top: 19, footprint: 1 };
export type Sources = Record<'air-view' | 'cloud-light' | 'cloud-march' | 'cloud-resolve' | 'planet-frame', string> & { /** With `part`: mixes two states of the weather. */ 'cloud-blend'?: string };

const BYTES = 1568, AIR = [64, 128, 32] as const;
/** Order in which a 4 x 4 block is filled: every four frames cover it evenly. */
const ORDER = [0, 10, 2, 8, 5, 15, 7, 13, 1, 11, 3, 9, 4, 14, 6, 12];
const halton = (i: number, b: number) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r; };

export class Planet {
  layout0!: GPUBindGroupLayout; group0!: GPUBindGroup; readonly out: GPUTexture; readonly distance: GPUTexture; /** light the solid ground sends on, and its colour */ readonly ground: GPUTexture; readonly colour: GPUTexture; private u: GPUBuffer; private uni = new ArrayBuffer(BYTES); private tex: GPUTexture[] = []; private pipes: Record<string, GPUComputePipeline> = {}; private hist: GPUTexture[]; private age: GPUTexture[]; readonly tally: GPUBuffer;
  private bind: Record<string, GPUBindGroup[]> = {}; private last: Camera | null = null; private slice = 0; private lit = false; bytes = 0; private cw: number; private ch: number;
  static async create(dev: GPUDevice, src: Sources, air: AirData, pages: PageData[], block: Int8Array, w: number, h: number, s: Settings) { const p = new Planet(dev, air, pages, block, w, h, s); await p.build(src); return p; }
  private constructor(private dev: GPUDevice, private air: AirData, private pages: PageData[], block: Int8Array, private w: number, private h: number, private s: Settings) {
    if (pages.length > 4 || pages.some(p => p.size !== pages[0]!.size)) throw new Error('up to four pages of one size, finest first');
    const B = { rgba16float: 8, rgba8unorm: 4, rgba8snorm: 4, r32uint: 4, r32float: 4 } as Record<string, number>, S = GPUTextureUsage.TEXTURE_BINDING, W = GPUTextureUsage.STORAGE_BINDING, D = GPUTextureUsage.COPY_DST;
    const make = (label: string, format: GPUTextureFormat, size: readonly [number, number, number?], usage: number, dimension: GPUTextureDimension = '2d', mipLevelCount = 1) => { const t = dev.createTexture({ label, format, size: size as [number, number, number], usage, dimension, mipLevelCount }); this.bytes += size[0] * size[1] * (size[2] ?? 1) * B[format]!; this.tex.push(t); return t; };
    const fill = (t: GPUTexture, data: ArrayBufferView, layer = 0, depth = 1, mipLevel = 0) => dev.queue.writeTexture({ texture: t, origin: [0, 0, layer], mipLevel }, data as GPUAllowSharedBufferSource, { bytesPerRow: (t.width >> mipLevel) * B[t.format]!, rowsPerImage: t.height >> mipLevel }, [t.width >> mipLevel, t.height >> mipLevel, depth]);
    const n = Math.max(pages.length, 1), z = pages[0]?.size ?? 64, g = pages[0]?.landSize ?? 32; this.cw = Math.ceil(w / s.block); this.ch = Math.ceil(h / s.block);
    this.u = dev.createBuffer({ label: 'planet', size: BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.tally = dev.createBuffer({ label: 'planet counts', size: 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    const t = { sun: make('sun', 'rgba16float', SUN, S | D), mean: make('mean', 'rgba16float', MEAN, S | D), phase: make('phase', 'rgba16float', [PHASE, 2], S | D), as: make('air light', 'rgba16float', AIR, S | W, '3d'), ap: make('air peak', 'rgba16float', AIR, S | W, '3d'), at: make('air through', 'rgba16float', AIR, S | W, '3d'),
      heights: make('cloud heights', 'rgba16float', [z, z, n], S | W | D), ext: make('cloud extinction', 'rgba16float', [z, z, n], S | W | D), kind: make('cloud kind', 'rgba8unorm', [z, z, n], S | W | D),
      ...s.part ? { heights2: make('cloud heights of two states', 'rgba16float', [z, z, 2 * n], S | D), ext2: make('cloud extinction of two states', 'rgba16float', [z, z, 2 * n], S | D), kind2: make('cloud kind of two states', 'rgba8unorm', [z, z, 2 * n], S | D) } : {}, span: make('cloud span', 'rgba16float', [z / 16, z / 16, n], S | D, '2d', pages[0]?.span.length ?? 1), land: make('land', 'rgba16float', [g, g, 2 * n], S | D),
      block: make('billows', 'rgba8snorm', [BLOCK, BLOCK, BLOCK], S | D, '3d'), shade: make('star depth', 'rgba8unorm', [s.lightSide, s.lightSide, s.lightSlices * 4], S | W, '3d'), cloud: make('cloud rays', 'rgba16float', [this.cw, this.ch], S | W), where: make('cloud place', 'r32float', [this.cw, this.ch], S | W) };
    this.t = t; this.hist = [0, 1].map(() => make('cloud full', 'rgba16float', [w, h], S | W)); this.age = [0, 1].map(() => make('cloud age', 'r32uint', [w, h], S | W)); const full: [number, number] = s.part ? [1, 1] : [w, h]; this.out = make('planet light', 'rgba16float', full, S | W | GPUTextureUsage.COPY_SRC); this.distance = make('solid distance', 'r32float', full, S | W | D); const g2: [number, number] = s.solid ? [w, h] : [1, 1]; this.ground = make('ground light', 'rgba16float', g2, S | W | GPUTextureUsage.COPY_SRC); this.colour = make('ground colour seen', 'rgba8unorm', g2, S | W);
    fill(t.sun, air.sun); fill(t.mean, air.mean); fill(t.phase, air.phase); fill(t.block, block, 0, BLOCK);
    pages.forEach((p, i) => { fill(t.heights, p.heights, i); fill(t.ext, p.ext, i); fill(t.kind, p.kind, i); p.span.forEach((x, m) => fill(t.span, x, i, 1, m)); fill(t.land, p.land, 2 * i, 2); });
    const ro = (d: Float32Array | Uint32Array, usage: number) => { const b = dev.createBuffer({ label: 'old planet table', size: Math.ceil(d.byteLength / 16) * 16, usage: usage | GPUBufferUsage.COPY_DST }); dev.queue.writeBuffer(b, 0, d as Float32Array<ArrayBuffer>); this.bytes += d.byteLength; return b; };
    this.mix = dev.createBuffer({ label: 'cloud share', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.raw = ro(air.raw, GPUBufferUsage.STORAGE); this.off = ro(air.offsets, GPUBufferUsage.UNIFORM); this.look = ro(air.look, GPUBufferUsage.UNIFORM);
  }
  private t: Record<string, GPUTexture>; private mix: GPUBuffer; private raw: GPUBuffer; private off: GPUBuffer; private look: GPUBuffer;
  private async build(src: Sources) {
    const d = this.dev, t = this.t, C = GPUShaderStage.COMPUTE, clamp = d.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear' }), rep = d.createSampler({ minFilter: 'linear', magFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' });
    type E = GPUBindGroupLayoutEntry; const T = (binding: number, viewDimension: GPUTextureViewDimension = '2d', sampleType: GPUTextureSampleType = 'float'): E => ({ binding, visibility: C, texture: { viewDimension, sampleType } }), O = (binding: number, format: GPUTextureFormat, viewDimension: GPUTextureViewDimension = '2d'): E => ({ binding, visibility: C, storageTexture: { access: 'write-only', format, viewDimension } }), U = (binding: number, type: GPUBufferBindingType = 'uniform'): E => ({ binding, visibility: C, buffer: { type } });
    const L = (entries: E[]) => d.createBindGroupLayout({ entries }), G = (layout: GPUBindGroupLayout, r: GPUBindingResource[], ids = r.map((_, i) => i)) => d.createBindGroup({ layout, entries: r.map((resource, i) => ({ binding: ids[i]!, resource })) }), v = (x: GPUTexture, dimension?: GPUTextureViewDimension) => x.createView(dimension ? { dimension } : {}), A = '2d-array' as const, b = (buffer: GPUBuffer) => ({ buffer });
    const samp: E[] = [{ binding: 1, visibility: C, sampler: { type: 'filtering' } }, { binding: 2, visibility: C, sampler: { type: 'filtering' } }];
    const l0 = L([U(0), ...samp, T(3), T(4), T(5)]), l0r = L([U(0), ...samp, T(3), T(4), T(5), T(6, '3d'), T(7, '3d'), T(8, '3d')]), g0 = G(l0, [b(this.u), clamp, rep, v(t.sun!), v(t.mean!), v(t.phase!)]), g0r = G(l0r, [b(this.u), clamp, rep, v(t.sun!), v(t.mean!), v(t.phase!), v(t.as!), v(t.ap!), v(t.at!)]);
    this.layout0 = l0; this.group0 = g0;
    const field: E[] = [T(0, A), T(1, A), T(2, A), T(3, A), T(4, '3d')], fr = [v(t.heights!, A), v(t.ext!, A), v(t.kind!, A), v(t.span!, A), v(t.block!)];
    const lField = L([...field]), lShade = L([...field, T(5, '3d')]), lLook = L([T(5, '3d'), T(6, A), U(7)]);
    const lBlend = L([U(0), T(1, A), T(2, A), T(3, A), O(4, 'rgba16float', A), O(5, 'rgba16float', A), O(6, 'rgba8unorm', A)]);
    const lAir = L([U(0, 'read-only-storage'), O(1, 'rgba16float', '3d'), O(2, 'rgba16float', '3d'), O(3, 'rgba16float', '3d'), U(4)]), lLight = L([O(0, 'rgba8unorm', '3d')]), lMarch = L([O(0, 'rgba16float'), O(1, 'r32float'), T(2, '2d', 'unfilterable-float'), U(3, 'storage')]), lRes = L([T(0), T(1, '2d', 'unfilterable-float'), T(2), T(3, '2d', 'uint'), O(4, 'rgba16float'), O(5, 'r32uint')]), lOut = L([T(0), T(1, '2d', 'uint'), O(2, 'rgba16float'), T(3, '2d', 'unfilterable-float'), T(4), T(5)]);
    const pipe = async (name: Exclude<keyof Sources, 'cloud-blend'> | 'cloud-blend', entryPoint: string, bgl: GPUBindGroupLayout[], constants?: Record<string, number>) => { const module = d.createShaderModule({ label: name, code: src[name]! }); this.pipes[name] = await computePipeline(d, name, { label: name, layout: d.createPipelineLayout({ bindGroupLayouts: bgl }), compute: { module, entryPoint, ...(constants ? { constants } : {}) } }); };
    await Promise.all([...this.s.part ? [] : [pipe('air-view', 'fill', [l0, lAir]), pipe('planet-frame', 'compose', [l0r, lLook, lOut], { SOLID: +this.s.solid })], pipe('cloud-light', 'light', [l0, lField, lLight]), pipe('cloud-march', 'march', [l0, lShade, lMarch], { COUNT: +this.s.count }), pipe('cloud-resolve', 'resolve', [l0, lRes]), ...this.s.part ? [pipe('cloud-blend', 'blend', [lBlend])] : []]);
    const [h0, h1] = this.hist as [GPUTexture, GPUTexture], [a0, a1] = this.age as [GPUTexture, GPUTexture];
    this.bind = { 'air-view': [g0, G(lAir, [b(this.raw), v(t.as!), v(t.ap!), v(t.at!), b(this.off)])], 'cloud-light': [g0, G(lField, fr), G(lLight, [v(t.shade!)])], 'cloud-march': [g0, G(lShade, [...fr, v(t.shade!)]), G(lMarch, [v(t.cloud!), v(t.where!), v(this.distance), b(this.tally)])],
      'cloud-resolve0': [g0, G(lRes, [v(t.cloud!), v(t.where!), v(h1), v(a1), v(h0), v(a0)])], 'cloud-resolve1': [g0, G(lRes, [v(t.cloud!), v(t.where!), v(h0), v(a0), v(h1), v(a1)])], 'planet-frame0': [g0r, G(lLook, [v(t.shade!), v(t.land!, A), b(this.look)], [5, 6, 7]), G(lOut, [v(h0), v(a0), v(this.out), v(this.distance), v(this.ground), v(this.colour)])], 'planet-frame1': [g0r, G(lLook, [v(t.shade!), v(t.land!, A), b(this.look)], [5, 6, 7]), G(lOut, [v(h1), v(a1), v(this.out), v(this.distance), v(this.ground), v(this.colour)])] };
    if (this.s.part) this.bind['cloud-blend'] = [G(lBlend, [b(this.mix), v(t.heights2!, A), v(t.ext2!, A), v(t.kind2!, A), v(t.heights!, A), v(t.ext!, A), v(t.kind!, A)])];
  }
  /** star: unit, body axes. still: the camera has not moved, so rays add up instead of fading. */
  frame(enc: GPUCommandEncoder, cam: Camera, star: V3, n: number, still: boolean, show = true, stamps?: (pass: string) => GPUComputePassTimestampWrites | undefined, run = true) {
    const s = this.s, R = this.air.radius, [E, N] = eastNorth(cam.at), Z = cam.at, f = new Float32Array(this.uni), u = new Uint32Array(this.uni), I = new Int32Array(this.uni), loc = (v: V3): V3 => [dot(v, E), dot(v, N), dot(v, Z)], k = 2 * Math.tan(cam.fov / 2) / this.w;
    const lens = (c: Camera) => { if (c.axes) return [lin([k, c.axes[0]]), lin([k, c.axes[1]]), c.fwd] as const; const r = cross(c.fwd, c.up), l = Math.hypot(...r), rt = lin([k / l, r]), up = cross(rt, c.fwd); return [rt, up, c.fwd] as const; }, set = (o: number, v: V3, w: number) => { f.set(v, o); f[o + 3] = w; };
    const [rt, up, fw] = lens(cam), c = s.block === 4 ? ORDER[n % 16]! : 0, jit = s.block === 4 ? Math.floor(n / 16) : n, J: [number, number] = still && jit > 0 ? [halton(jit, 2) - 0.5, halton(jit, 3) - 0.5] : [0, 0];
    set(0, [0, 0, cam.alt], R); set(4, loc(rt), s.top); set(8, loc(up), k * s.footprint); set(12, loc(fw), cam.alt); set(16, loc(star), this.air.top); f.set([this.w, this.h, this.cw, this.ch], 20); u.set([n, c % 4, c >> 2, this.pages.length], 24); f.set([...J, s.quality, s.block], 28);
    for (let i = 0; i < 3; i++) set(32 + i * 4, [E[i]!, N[i]!, Z[i]!], 0);
    const old = this.last ?? cam, [prt, pup, pfw] = lens(old), rel = lin([R + old.alt, old.at], [-R, Z]); set(44, loc(rel), 0); set(48, loc(prt), 0); set(52, loc(pup), 0); set(56, loc(pfw), 0);
    const slices = s.lightSlices * this.pages.length, even = this.lit || !!s.part, first = even ? this.slice : 0, now = even ? Math.min(s.lightPerFrame, slices - first) : slices; this.next = (first + now) % slices; f.set([s.lightSide, s.lightSlices, first, now], 60); f.set([this.last ? still ? 2 : 1 : 0, s.farSteps, s.shadowSteps, s.farFrom], 64);
    this.pages.forEach((p, i) => { const o = 68 + i * 16, d = R; set(o, loc(p.e), dot(p.e, Z) * d); set(o + 4, loc(p.n), dot(p.n, Z) * d); set(o + 8, loc(p.c), dot(p.c, Z) * d); f.set([p.texel, p.texel * p.size / 2, i, 1], o + 12); });
    const oct = (o: number, l: number, shift: V3, seed: number) => { for (let i = 0; i < 3; i++) { const q = Z[i]! * R / l + shift[i]!, w = Math.floor(q); f[o + i] = q - w; I[o + 4 + i] = w; } f[o + 3] = 1 / l; I[o + 7] = seed; };
    for (let i = 0; i < 8; i++) oct(132 + i * 8, 16 * 3.4 / 2 ** i, [0.319 * i, 0.137 * i, 0.731 * i], 0);
    const fam = (at: number, count: number, long: number, seed: number) => { for (let i = 0; i < count; i++) oct(196 + (at + i) * 8, long / 2.03 ** i, [17.3 * i, -9.1 * i, 4.7 * i], seed + 131 * i); }; fam(0, 11, 60, 301); fam(11, 8, 9, 311); oct(196 + 19 * 8, 14, [0, 0, 0], 330); oct(196 + 20 * 8, 14, [0, 0, 0], 331);
    f.set(still ? [halton(n + 1, 2) - 0.5, halton(n + 1, 3) - 0.5] : [0, 0], 388);
    this.dev.queue.writeBuffer(this.u, 0, this.uni); this.last = { ...cam };
    this.lights = now; if (run) this.passes(enc, n, show, stamps);
  }
  private lights = 0; private next = 0;
  /** The passes alone, for when the solid ground is drawn between the camera's set-up and them. */
  passes(enc: GPUCommandEncoder, n: number, show = true, stamps?: (pass: string) => GPUComputePassTimestampWrites | undefined) {
    if (!this.pages.length) return; const s = this.s, now = this.lights; this.lit = true; this.slice = this.next;
    const go = (name: string, bind: string, x: number, y: number, z = 1) => { const p = enc.beginComputePass({ label: name, timestampWrites: stamps?.(name) } as GPUComputePassDescriptor); p.setPipeline(this.pipes[name]!); this.bind[bind]!.forEach((g, i) => p.setBindGroup(i, g)); p.dispatchWorkgroups(x, y, z); p.end(); }, q = n & 1;
    // The passes read the pages of the moment: mixed anew when the clock or the states have changed.
    if (s.part && this.mixed !== this.share) { this.mixed = this.share; const z = Math.ceil(this.pages[0]!.size / 8); go('cloud-blend', 'cloud-blend', z, z, this.pages.length); }
    if (!s.part) go('air-view', 'air-view', AIR[0] / 8, AIR[1] / 8); go('cloud-light', 'cloud-light', s.lightSide / 8, s.lightSide / 8, now); go('cloud-march', 'cloud-march', Math.ceil(this.cw / 8), Math.ceil(this.ch / 8)); go('cloud-resolve', `cloud-resolve${q}`, Math.ceil(this.w / 8), Math.ceil(this.h / 8)); if (show) go('planet-frame', `planet-frame${q}`, Math.ceil(this.w / 8), Math.ceil(this.h / 8));
  }
  /** What the last frame `n` left: light and share passing, place and age, a full-size plane each. */
  history(n: number) { return { cloud: this.hist[n & 1]!, place: this.age[n & 1]! }; }
  /** Depth of cloud towards the star, a stack of slices a page. */
  get sunDepth() { return this.t.shade!; }
  private share = 0; private mixed = NaN;
  /** Two states of the weather half an hour apart, in the same places; `pages`: those places, with skip maps that hold for both. All shadows are made again, a few slices a frame. */
  setStates(pages: PageData[], states: readonly [PageData[], PageData[]]) {
    const put = (t: GPUTexture, data: ArrayBufferView, layer: number, bytes: number, mipLevel = 0) => this.dev.queue.writeTexture({ texture: t, origin: [0, 0, layer], mipLevel }, data as GPUAllowSharedBufferSource, { bytesPerRow: (t.width >> mipLevel) * bytes }, [t.width >> mipLevel, t.height >> mipLevel]);
    states.flat().forEach((p, i) => { put(this.t.heights2!, p.heights, i, 8); put(this.t.ext2!, p.ext, i, 8); put(this.t.kind2!, p.kind, i, 4); });
    pages.forEach((p, i) => p.span.forEach((x, m) => put(this.t.span!, x, i, 8, m)));
    this.pages = pages; this.mixed = NaN; this.lit = false; this.slice = 0;
  }
  /** Where between the two states the clock stands, 0 to 1. */
  setShare(share: number) { this.share = share; if (share !== this.mixed) this.dev.queue.writeBuffer(this.mix, 0, new Uint32Array([new Uint32Array(new Float32Array([share]).buffer)[0]!, this.pages.length, 0, 0])); }
  /** Other light and air in the same tables. */
  setAir(a: AirData) {
    const put = (t: GPUTexture, data: Uint16Array) => this.dev.queue.writeTexture({ texture: t }, data as Uint16Array<ArrayBuffer>, { bytesPerRow: t.width * 8 }, [t.width, t.height]);
    this.air = a; put(this.t.sun!, a.sun); put(this.t.mean!, a.mean); put(this.t.phase!, a.phase);
  }
  get width() { return this.w; }
  get height() { return this.h; }
  get radius() { return this.air.radius; }
  /** Texels along a side of the pages it was made for. */
  get pageSide() { return this.t.heights!.width; }
  cut() { this.last = null; }
  destroy() { for (const t of this.tex) t.destroy(); for (const b of [this.mix, this.u, this.tally, this.raw, this.off, this.look]) b.destroy(); }
}

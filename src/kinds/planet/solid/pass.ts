// Height pages on the GPU: a pool, a table to find them, a list of what the last frame missed. The pages themselves come from a worker.
import { type V3 } from '../data';
import type { Planet } from '../index';

export interface PageKey { face: number; level: number; i: number; j: number }
/** One baked page: 67 x 67 (one texel before, two after), heights in metres from `mid`, slope variance left out, square root of reflectance, roughness over 0.5. */
export interface BakedPage extends PageKey { mid: number; lo: number; hi: number; high: Uint16Array; look: Uint8Array }
export interface SolidLook { /** highest ground, km */ top: number; /** pixels a texel */ detail: number; finest: number; soil: boolean; surge: number; width: number; /** angular radius of the star */ star: number; /** level sea at height zero */ sea: boolean }
export type SolidSources = Record<'solid-start' | 'solid-trace' | 'solid-seen', string>;
export const TILE = 68, PAGE = 67, ROW = 30, ATLAS = 2048, JOBS = 8, ASKS = 8192;
const LAYERS = 48 + 18;
export const keyOf = (k: PageKey) => `${k.face}/${k.level}/${k.i}/${k.j}`;

export class Solid {
  get light() { return this.base.ground; } bytes = 0; private u: GPUBuffer; private uni = new ArrayBuffer(64 + 26 * 32); private t: Record<string, GPUTexture> = {}; private slots: GPUBuffer; private jobs: GPUBuffer; readonly ask: GPUBuffer; private pipes: Record<string, GPUComputePipeline> = {}; private bind: Record<string, GPUBindGroup[]> = {};
  private have = new Map<string, { slot: number; key: PageKey; seen: boolean }>(); private table = new Map<string, string>(); private free: number[]; private queue: string[] = []; readonly capacity: number;
  static async create(dev: GPUDevice, base: Planet, src: SolidSources, look: SolidLook, layers = 2, air = false, count = false) { const s = new Solid(dev, base, look, layers); await s.build(src, air, count); return s; }
  private constructor(private dev: GPUDevice, private base: Planet, private look: SolidLook, layers: number) {
    if (base.ground.width < 2) throw new Error('the planet needs the setting `solid`');
    const S = GPUTextureUsage.TEXTURE_BINDING, W = GPUTextureUsage.STORAGE_BINDING, D = GPUTextureUsage.COPY_DST, w = base.width, h = base.height; this.capacity = ROW * ROW * layers; this.free = Array.from({ length: this.capacity }, (_, i) => this.capacity - 1 - i);
    const make = (label: string, format: GPUTextureFormat, size: [number, number, number], usage: number) => { const b = format === 'rgba16float' ? 8 : 4; this.bytes += size[0] * size[1] * size[2] * b; return dev.createTexture({ label, format, size, usage }); };
    this.t = { table: make('page table', 'r32uint', [128, 128, LAYERS], S | D), high: make('heights', 'rg16float', [ATLAS, ATLAS, layers], S | D), look: make('ground colour', 'rgba8unorm', [ATLAS, ATLAS, layers], S | D), seen: make('star and sky seen', 'rgba8unorm', [ATLAS, ATLAS, layers], S | W), start: make('ray starts', 'r32float', [Math.ceil(w / 8), Math.ceil(h / 8), 1], S | W) };
    const B = GPUBufferUsage;
    this.u = dev.createBuffer({ label: 'solid planet', size: this.uni.byteLength, usage: B.UNIFORM | B.COPY_DST }); this.slots = dev.createBuffer({ label: 'solid planet pages', size: this.capacity * 16, usage: B.STORAGE | B.COPY_DST }); this.jobs = dev.createBuffer({ label: 'solid planet jobs', size: JOBS * 32, usage: B.STORAGE | B.COPY_DST }); this.ask = dev.createBuffer({ label: 'solid planet asks', size: 32 + ASKS * 8, usage: B.STORAGE | B.COPY_SRC | B.COPY_DST });
  }
  private async build(src: SolidSources, air: boolean, count: boolean) {
    const d = this.dev, C = GPUShaderStage.COMPUTE, t = this.t; type E = GPUBindGroupLayoutEntry; const A = '2d-array' as const;
    const T = (binding: number, viewDimension: GPUTextureViewDimension = '2d', sampleType: GPUTextureSampleType = 'float'): E => ({ binding, visibility: C, texture: { viewDimension, sampleType } }), O = (binding: number, format: GPUTextureFormat, viewDimension: GPUTextureViewDimension = '2d'): E => ({ binding, visibility: C, storageTexture: { access: 'write-only', format, viewDimension } }), U = (binding: number, type: GPUBufferBindingType): E => ({ binding, visibility: C, buffer: { type } });
    const L = (entries: E[]) => d.createBindGroupLayout({ entries }), G = (layout: GPUBindGroupLayout, r: GPUBindingResource[]) => d.createBindGroup({ layout, entries: r.map((resource, binding) => ({ binding, resource })) }), v = (x: GPUTexture, a = false) => x.createView(a ? { dimension: A } : {}), b = (buffer: GPUBuffer) => ({ buffer });
    const pages: E[] = [U(0, 'uniform'), T(1, A, 'uint'), T(2, A), T(3, A), U(4, 'read-only-storage')], pr = [b(this.u), v(t.table!, true), v(t.high!, true), v(t.look!, true), b(this.slots)], lp = L(pages), ls = L([...pages, T(5, A)]), l0 = this.base.layout0, g0 = this.base.group0;
    const lStart = L([O(0, 'r32float')]), lTrace = L([T(0, '2d', 'unfilterable-float'), O(1, 'r32float'), O(2, 'rgba16float'), U(3, 'storage'), O(4, 'rgba8unorm')]), lSeen = L([O(0, 'rgba8unorm', A), U(1, 'read-only-storage')]);
    const pipe = async (name: keyof SolidSources, entryPoint: string, bgl: GPUBindGroupLayout[], constants?: Record<string, number>) => { this.pipes[name] = await d.createComputePipelineAsync({ label: name, layout: d.createPipelineLayout({ bindGroupLayouts: bgl }), compute: { module: d.createShaderModule({ label: name, code: src[name] }), entryPoint, ...(constants ? { constants } : {}) } }); };
    await Promise.all([pipe('solid-start', 'start', [l0, lp, lStart]), pipe('solid-trace', 'trace', [l0, ls, lTrace], { AIR: +air, COUNT: +count }), pipe('solid-seen', 'seen', [l0, lp, lSeen])]); const p = G(lp, pr);
    this.bind = { 'solid-start': [g0, p, G(lStart, [v(t.start!)])], 'solid-trace': [g0, G(ls, [...pr, v(t.seen!, true)]), G(lTrace, [v(t.start!), v(this.base.distance), v(this.light), b(this.ask), v(this.base.colour)])], 'solid-seen': [g0, p, G(lSeen, [v(t.seen!, true), b(this.jobs)])] };
  }
  /** at: unit direction under the camera; star: unit. Both in body axes. */
  frame(enc: GPUCommandEncoder, at: V3, star: V3, stamps?: (pass: string) => GPUComputePassTimestampWrites | undefined, draw = true) {
    const f = new Float32Array(this.uni), I = new Int32Array(this.uni), s = this.look, R = this.base.radius; if (Math.hypot(at[0] - this.stood[0], at[1] - this.stood[1], at[2] - this.stood[2]) * R > 0.02) { this.refused.clear(); this.stood = [...at]; } f.set([...at, R, ...star, s.star, s.top, s.detail, s.finest, s.surge, +s.soil, s.width, +s.sea, 4]);
    for (let l = 0; l < 26; l++) for (let k = 0; k < 3; k++) { const x = (at[k]! + 1) * 2 ** l / 2, w = Math.floor(x); I[16 + l * 4 + k] = w; f[16 + 104 + l * 4 + k] = x - w; }
    this.dev.queue.writeBuffer(this.u, 0, this.uni); this.dev.queue.writeBuffer(this.ask, 0, new Uint32Array(8));
    const go = (name: string, x: number, y: number, z = 1) => { const p = enc.beginComputePass({ label: name, timestampWrites: stamps?.(name) } as GPUComputePassDescriptor); p.setPipeline(this.pipes[name]!); this.bind[name]!.forEach((g, i) => p.setBindGroup(i, g)); p.dispatchWorkgroups(x, y, z); p.end(); };
    let todo = this.queue.splice(0, JOBS); this.later.push(...todo); if (!todo.length) todo = this.later.splice(0, JOBS); const j = new Uint32Array(JOBS * 8); let n = 0; for (const k of todo) { const h = this.have.get(k); if (!h) continue; j.set([h.slot, h.key.face, h.key.level, 0, h.key.i, h.key.j, 0, 0], n++ * 8); } if (n) { this.dev.queue.writeBuffer(this.jobs, 0, j); go('solid-seen', 9, 9, n); }
    if (!draw) return; const w = this.base.width, h = this.base.height; go('solid-start', Math.ceil(w / 64), Math.ceil(h / 64)); go('solid-trace', Math.ceil(w / 8), Math.ceil(h / 8));
  }
  /** Pages whose shadow is due again: the first bake could not see neighbours that came after. */
  private later: string[] = [];
  get pending() { return this.queue.length + this.later.length; }
  has(k: PageKey) { return this.have.has(keyOf(k)); }
  /** Pages turned away because everything here was worth more: do not ask again until the view has moved. */
  readonly refused = new Set<string>(); private stood: V3 = [0, 0, 0];
  wants(k: PageKey) { const id = keyOf(k); return !this.have.has(id) && !this.refused.has(id); }
  /** Highest ground of any page seen so far, km. */
  highest = -1e9;
  get used() { return this.have.size; }
  /** Takes a baked page; false when it was turned away. When the pool is full the page least fitting the present view goes: `worth` gives each key a value, larger is kept. frame: the present frame number, for a slow entry; left out, the page is in at once. */
  add(p: BakedPage, worth: (k: PageKey) => number, frame = -1000): boolean {
    const id = keyOf(p); if (this.have.has(id)) return true; if (!this.free.length) { let w = Infinity, out = ''; for (const [k, h] of this.have) { if (h.key.level <= 2) continue; const x = worth(h.key); if (x < w) { w = x; out = k; } } if (w >= worth(p)) { this.refused.add(id); return false; } this.drop(out); }
    this.highest = Math.max(this.highest, p.hi / 1000); const slot = this.free.pop()!, n = slot % (ROW * ROW), layer = Math.floor(slot / (ROW * ROW)), o = [(n % ROW) * TILE, Math.floor(n / ROW) * TILE, layer], q = this.dev.queue;
    q.writeTexture({ texture: this.t.high!, origin: o }, p.high as Uint16Array<ArrayBuffer>, { bytesPerRow: PAGE * 4 }, [PAGE, PAGE]); q.writeTexture({ texture: this.t.look!, origin: o }, p.look as Uint8Array<ArrayBuffer>, { bytesPerRow: PAGE * 4 }, [PAGE, PAGE]);
    q.writeBuffer(this.slots, slot * 16, new Float32Array([p.mid / 1000, frame, p.hi / 1000, 2 * this.base.radius / (2 ** p.level * 64)])); this.have.set(id, { slot, key: { face: p.face, level: p.level, i: p.i, j: p.j }, seen: false }); this.point(p, slot + 1); this.queue.push(id); return true;
  }
  private cell(k: PageKey): [number, number, number] { return [k.i & 127, k.j & 127, k.level < 8 ? k.level * 6 + k.face : 40 + k.level]; }
  private point(k: PageKey, v: number) { const c = this.cell(k), at = c.join(); const tag = (Math.imul(k.face, 0x9e3779b1) ^ Math.imul(k.i >> 7, 0x85ebca6b) ^ Math.imul(k.j >> 7, 0xc2b2ae35)) >>> 13; const old = this.table.get(at); if (v && old && old !== keyOf(k)) this.drop(old, false); this.table.set(at, keyOf(k)); this.dev.queue.writeTexture({ texture: this.t.table!, origin: c }, new Uint32Array([v ? (v | tag << 13) >>> 0 : 0]), { bytesPerRow: 4 }, [1, 1]); }
  private drop(id: string, clear = true) { const h = this.have.get(id); if (!h) return; this.have.delete(id); this.free.push(h.slot); if (clear) { this.point(h.key, 0); this.table.delete(this.cell(h.key).join()); } }
  /** The star has moved: every page renews its shadows, a few a frame. */
  relight() { this.queue = [...this.have.keys()]; }
  destroy() { for (const t of Object.values(this.t)) t.destroy(); for (const b of [this.u, this.slots, this.jobs, this.ask]) b.destroy(); }
}
/** Adds the coarser pages over each page, coarse first. The ray start, the shadows and a page's slow entry all read them, and never ask. */
export function withParents(keys: PageKey[]): PageKey[] {
  const m = new Map<string, PageKey>(); for (let k of keys) for (;;) { const id = keyOf(k); if (m.has(id)) break; m.set(id, k); if (k.level < 2) break; k = { face: k.face, level: k.level - 1, i: k.i >> 1, j: k.j >> 1 }; } return [...m.values()].sort((a, b) => a.level - b.level);
}
/** Reads the list the trace pass left: distinct pages, most wanted first, each with its coarser ones. */
export function wanted(data: Uint32Array): PageKey[] {
  const n = Math.min(data[0]!, ASKS), m = new Map<string, { k: PageKey; n: number }>(); for (let q = 0; q < n; q++) { const a = data[8 + q * 2]!, b = data[9 + q * 2]!, k = { face: a >>> 25, level: b >>> 25, i: a & 0x1ffffff, j: b & 0x1ffffff }, id = keyOf(k), e = m.get(id); if (e) e.n++; else m.set(id, { k, n: 1 }); }
  return withParents([...m.values()].sort((x, y) => x.k.level - y.k.level || y.n - x.n).map(x => x.k));
}

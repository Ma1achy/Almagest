/** What the march inside a giant reads (body/deep/march.wgsl): blocks of cloud in one texture, wide ones at once, fine ones as rays ask for them, the light in its cells, gas and pages. Under 300 MB. */
import { noteFault } from '../../../core/spawn';
import { BLOCK, LEVELS, type Level } from '../../../deep/core';
import { DeepWorker, SITES, type LightMade } from '../../../deep/work';
import type { Site, SiteHead } from '../../../deep/site';
import { half } from '../../planet/data';
import { retire } from '../../gpu/retired';
import { file } from '../giants/look';

/** Blocks along the texture of cells, and layers of them: room for 102,400. */
export const ACROSS = 64, LAYERS = 25, ROOM = ACROSS * ACROSS * LAYERS;
const up = (n: number) => Math.ceil(n / BLOCK), count = (n: number, nz: number) => up(n) ** 2 * up(nz);
/** Light: places of a block each way, blocks along its texture and layers of them, room for 61,440; layers of a level at most. */
export const SUN = 4, SUNS = [32, 60] as const, SUN_ROOM = SUNS[0] ** 2 * SUNS[1], SUN_LAYERS = 128;
/** Where each level's blocks begin among the words: fine ones, wide ones, then those of light. */
export const PLACES = (() => { let at = 0; const of = LEVELS.map(L => { const fine = at; if (L.step > 1) at += count(L.n, L.nz); const wide = at; at += count(L.n / L.step, L.nz / L.step); return { fine, wide, sun: 0 }; }), cells = at; LEVELS.forEach((L, l) => { of[l]!.sun = at; at += (L.sn / SUN) ** 2 * SUN_LAYERS / SUN; }); return { of, cells, all: at }; })();
/** Middle of a block on the level's own ground, km over `u`, and its layer's share of the clouds' height. */
export function middle(L: Level, id: number): [x: number, y: number, high: number] { const b = up(L.n), bz = up(L.nz), k = id % bz, j = Math.floor(id / bz); const at = (i: number) => ((i + .5) * BLOCK - L.n / 2) * L.cell; return [at(j % b), at(Math.floor(j / b)), (k + .5) * BLOCK / L.nz]; }
/** A new block comes in over this long, s; blocks of cloud and of light to a question of the worker. */
const IN_S = .8, AT_ONCE = 384, LIT_AT_ONCE = 96;
/** Rows of the gas: 13 of four for each height, then tables of heights: a first row (lowest height, places a km), 4096 places. */
export function gasRows(site: Pick<Site, 'head' | 'numbers'>, light: readonly Float32Array[], sun: readonly Float32Array[]): { data: Float32Array<ArrayBuffer>; tables: number[]; suns: number[] } {
  const n = site.head.rows, all = [...light, ...sun], data = new Float32Array(4 * (13 * n + all.length * 1025)), tables: number[] = [];
  for (let i = 0; i < n; i++) data.set(site.numbers.subarray(16 + 50 * i, 66 + 50 * i), 52 * i);
  if (sun.some(z => z.length > SUN_LAYERS)) throw new Error('Light has too many layers');
  all.forEach((zs, l) => {
    const at = 13 * n + l * 1025, a = zs[0]!, d = (zs[zs.length - 1]! - a) / 4095; tables.push(at); data[4 * at] = a; data[4 * at + 1] = 1 / d;
    for (let i = 0, k = 0; i < 4096; i++) { const z = a + d * i; while (k + 2 < zs.length && zs[k + 1]! < z) k++; data[4 * (at + 1) + i] = k + (z - zs[k]!) / (zs[k + 1]! - zs[k]!); }
  });
  return { data, tables: tables.slice(0, light.length), suns: tables.slice(light.length) };
}
/** Blocks that hold a place in a texture, by where their word stands. A word: 0 not here, 1 empty, else its place and two, and over 24 bits how far it has come in, 255 whole. */
class Pool {
  readonly used = new Map<number, number>(); readonly coming = new Map<number, number>(); private next = 0;
  constructor(private readonly room: number, private readonly set: (at: number, v: number) => void, private readonly words: Uint32Array) {}
  /** The first `n` places are taken for good. */
  keep(n: number): number { const a = this.next; this.next += n; if (this.next > this.room) throw new Error('The clouds do not fit'); return a; }
  /** A place for a block; the one unseen for longest goes where none is free. -1: all are in the picture. */
  take(at: number, tick: number): number {
    let s = this.next < this.room ? this.next++ : -1;
    if (s < 0) { let old = -1, t = tick; for (const [a, q] of this.used) if (q < t) { t = q; old = a; } if (old < 0) return -1; s = (this.words[old]! & 0xffffff) - 2; this.used.delete(old); this.coming.delete(old); this.set(old, 0); }
    this.used.set(at, tick); this.coming.set(at, 0); this.set(at, s + 2 + 2 ** 24); return s;
  }
  step(part: number): void { for (const [at, was] of this.coming) { const now = Math.min(was + part, 1); this.set(at, (this.words[at]! & 0xffffff) + Math.max(Math.round(255 * now), 1) * 2 ** 24); if (now >= 1) this.coming.delete(at); else this.coming.set(at, now); } }
  clear(): void { this.used.clear(); this.coming.clear(); this.next = 0; }
}

export class DeepStore {
  readonly words = new Uint32Array(PLACES.all); head: SiteHead | null = null; light: { made: LightMade; first: number }[] = [];
  cells: GPUTexture | null = null; blocks!: GPUBuffer; asked!: GPUBuffer; pages: GPUTexture | null = null; lights: GPUTexture[] = []; lumps: GPUTexture | null = null; gas: GPUBuffer | null = null;
  numbers: Float32Array | null = null; /** Textures are others: bind again. */ changed = false; failed = false;
  private readonly worker = new DeepWorker('giant inside');
  private readonly put_ = (at: number, v: number) => { this.words[at] = v; this.device.queue.writeBuffer(this.blocks, 4 * at, this.words, at, 1); };
  private readonly clouds = new Pool(ROOM, this.put_, this.words); private readonly sunny = new Pool(SUN_ROOM, this.put_, this.words); private readonly dark = new Map<number, number>(); private readonly anew = new Set<number>();
  near: GPUTexture[] = []; private readonly wants = new Map<number, number>(); private busy = false; private reading = false; private tick = 0; private of = '';
  private staging!: GPUBuffer; private closeReady = false;
  constructor(private readonly device: GPUDevice, private readonly again: () => void) {}
  /** All wide cells and all light are here: it can be drawn. */
  get ready() { return !!this.cells && this.light.length === LEVELS.length && !!this.lumps; }
  get waits() { return !this.failed && (!this.ready || this.busy || this.clouds.coming.size > 0 || this.sunny.coming.size > 0); }
  get fineBlocks() { return this.clouds.used.size; }
  get sunBlocks() { return this.sunny.used.size; }
  get bytes() { return this.cells ? ROOM * 2048 + SUN_ROOM * 1280 + 2 * this.words.byteLength : 0; }

  /** Lays a place for a star that stands there, `sun` east, north, up. */
  open(name: string, sun: readonly number[]): void {
    const of = `${name} ${sun.map(x => x.toFixed(3)).join()}`; if (of === this.of) return; this.close_(); this.of = of; this.failed = false; const mine = () => this.of === of, d = this.device;
    const all = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST;
    void (async () => {
      const url = SITES[name]?.(); if (!url) throw new Error(`No place "${name}" inside a giant`); const bytes = await file(url); if (!mine()) return;
      const { head, numbers, pages } = await this.worker.ask({ open: { file: bytes, sun } }); if (!mine()) return;
      this.head = head!; this.numbers = numbers!; this.blocks = d.createBuffer({ label: 'giant blocks', size: this.words.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      this.asked = d.createBuffer({ label: 'giant blocks asked for', size: 4 * Math.ceil(PLACES.all / 32), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC }); this.staging = d.createBuffer({ label: 'giant blocks told', size: this.asked.size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      const cells = d.createTexture({ label: 'giant cells', dimension: '3d', format: 'rgba8unorm', size: [BLOCK * ACROSS, BLOCK * ACROSS, BLOCK * LAYERS], usage: all }), side = Math.max(...head!.pages.map(p => p.n)), page = d.createTexture({ label: 'giant pages', format: 'rg16float', size: [side, side, pages!.length], usage: all });
      this.cells = cells; this.pages = page; this.near = (['rgba16float', 'rgba16float', 'rgba8snorm'] as const).map((format, k) => d.createTexture({ label: `giant near light ${k}`, dimension: '3d', format, size: [SUN * SUNS[0], SUN * SUNS[0], SUN * SUNS[1]], usage: all })); pages!.forEach((p, l) => { const n = head!.pages[l]!.n, o = new Uint16Array(2 * n * n); for (let i = 0; i < n * n; i++) { o[2 * i] = half(p[8 * i + 4]!); o[2 * i + 1] = half(p[8 * i + 7]!); } d.queue.writeTexture({ texture: page, origin: [0, 0, l] }, o, { bytesPerRow: 4 * n }, [n, n, 1]); });
      const lump = (await this.worker.ask({ lumps: true })).floats!; if (!mine()) return; this.lumps = d.createTexture({ label: 'giant lumps', dimension: '3d', format: 'r16float', size: [128, 128, 128], usage: all }); d.queue.writeTexture({ texture: this.lumps }, Uint16Array.from(lump, half), { bytesPerRow: 256, rowsPerImage: 128 }, [128, 128, 128]);
      for (let l = 0; l < LEVELS.length; l++) { const { words } = await this.worker.ask({ level: l }); if (!mine()) return; this.lay(l, words!); this.again(); }
      const made: LightMade[] = []; for (let l = LEVELS.length - 1; l >= 0; l--) { made[l] = (await this.worker.ask({ star: l })).light!; if (!mine()) return; }
      this.lightUp(made); this.changed = true; this.again();
      await this.worker.ask({ close: true }); if (!mine()) return; this.closeReady = true; this.serve(); this.again();
    })().catch((e: unknown) => { if (!mine()) return; this.failed = true; noteFault('The inside of a giant could not be laid.', String(e)); });
  }
  private origin(s: number): [number, number, number] { return [BLOCK * (s % ACROSS), BLOCK * (Math.floor(s / ACROSS) % ACROSS), BLOCK * Math.floor(s / ACROSS / ACROSS)]; }
  /** Wide blocks of a level, 513 words each; those that it does not name hold nothing. Whole rows of the texture at a time. */
  private lay(l: number, w: Uint32Array<ArrayBuffer>): void {
    const first = PLACES.of[l]!.wide, L = LEVELS[l]!, many = count(L.n / L.step, L.nz / L.step), n = w.length / 513; this.words.fill(1, first, first + many); let s = this.clouds.keep(n);
    for (let i = 0; i < n;) {
      const run = Math.min(ACROSS - s % ACROSS, n - i), o = new Uint32Array(512 * run);
      for (let q = 0; q < run; q++) { const a = 513 * (i + q); this.words[first + w[a]!] = s + q + 2 + 255 * 2 ** 24; for (let r = 0; r < 64; r++) o.set(w.subarray(a + 1 + 8 * r, a + 9 + 8 * r), 8 * (r * run + q)); }
      this.device.queue.writeTexture({ texture: this.cells!, origin: this.origin(s) }, o, { bytesPerRow: 32 * run, rowsPerImage: 8 }, [8 * run, 8, 8]); s += run; i += run;
    }
    this.device.queue.writeBuffer(this.blocks, 4 * first, this.words, first, many);
  }
  private lightUp(made: LightMade[]): void {
    const side = Math.max(...LEVELS.map(L => L.ln)), deep = made.reduce((a, m) => a + m.layers, 0), make = (label: string, format: GPUTextureFormat) => this.device.createTexture({ label, dimension: '3d', format, size: [side, side, deep], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    this.lights = [make('giant star light', 'rgba16float'), make('giant later light', 'rgba16float'), make('giant light streams', 'rgba8snorm')]; let first = 0;
    this.light = made.map((m, l) => { const n = LEVELS[l]!.ln; [m.beam, m.soft, m.flow].forEach((x, k) => this.device.queue.writeTexture({ texture: this.lights[k]!, origin: [0, 0, first] }, x, { bytesPerRow: (k < 2 ? 8 : 4) * n, rowsPerImage: n }, [n, n, m.layers])); const o = { made: { ...m, beam: new Uint16Array(0), soft: new Uint16Array(0), flow: new Int8Array(0) }, first }; first += m.layers; return o; });
  }
  /** After a picture's passes: what its rays asked for is read back when the card is done. */
  read(enc: GPUCommandEncoder): (() => void) | null { if (!this.closeReady || this.reading) return null; this.reading = true; enc.copyBufferToBuffer(this.asked, 0, this.staging, 0, this.asked.size); enc.clearBuffer(this.asked);
    const of = this.of, s = this.staging; return () => { s.mapAsync(GPUMapMode.READ).then(() => { if (of === this.of) this.told(new Uint32Array(s.getMappedRange())); s.unmap(); this.reading = false; }, () => { this.reading = false; }); }; }
  told(bits: Uint32Array): void {
    this.tick++; for (let w = 0; w < bits.length; w++) { let b = bits[w]!; while (b) { const k = 31 - Math.clz32(b), at = 32 * w + k; b = (b & ~(1 << k)) >>> 0; const pool = at < PLACES.cells ? this.clouds : this.sunny; if (pool.used.has(at)) pool.used.set(at, this.tick); else if (this.words[at] === 0) { if (at < PLACES.cells) this.wants.set(at, this.tick); else this.dark.set(at, this.tick); } } }
    this.serve();
  }
  /** Where the eye is, from the ground of the place, km: nearer blocks first. */
  eye: readonly [number, number, number] = [0, 0, 0];
  private serve(): void {
    if (this.busy || !this.closeReady) return; const { u, zb, zt } = this.head!, late = (m: Map<number, number>) => { for (const [at, t] of m) if (t <= this.tick - 4) m.delete(at); }; late(this.wants); late(this.dark);
    // Clouds first: light is solved through the cells that are here.
    const cloud = this.wants.size > 0, todo = cloud ? [...this.wants.keys()] : this.dark.size ? [...this.dark.keys()] : [...this.anew]; if (!todo.length) return;
    const all = todo.map(at => {
      let l = LEVELS.length - 1; while (at < (cloud ? PLACES.of[l]!.fine : PLACES.of[l]!.sun)) l--; const L = LEVELS[l]!, id = at - (cloud ? PLACES.of[l]!.fine : PLACES.of[l]!.sun);
      if (cloud) { const [x, y, h] = middle(L, id); return { at, l, id, far: Math.hypot(x * u - this.eye[0], y * u - this.eye[1], zb + (zt - zb) * h - this.eye[2]) / L.cell }; }
      const b = L.sn / SUN, j = Math.floor(id / Math.ceil(this.sunLayers[l]! / SUN)), w = L.n * L.cell * u / b; return { at, l, id, far: Math.hypot((j % b + .5 - b / 2) * w - this.eye[0], (Math.floor(j / b) + .5 - b / 2) * w - this.eye[1]) / L.cell };
    }).sort((a, b) => a.far - b.far), of = all[0]!.l, now = all.filter(x => x.l === of).slice(0, cloud ? AT_ONCE : LIT_AT_ONCE), ids = now.map(x => x.id), name = this.of; this.busy = true;
    this.worker.ask(cloud ? { blocks: ids, of } : { light: ids, of, anew: this.moved.delete(of) }).then(({ words, near }) => {
      if (name !== this.of) return;
      if (words) { this.moved.add(of); now.forEach((x, q) => { this.wants.delete(x.at); this.put(x.at, words.subarray(512 * q, 512 * q + 512)); }); }
      if (near) now.forEach((x, q) => {
        this.dark.delete(x.at); this.anew.delete(x.at); const w = this.words[x.at]!, s = w ? (w & 0xffffff) - 2 : this.sunny.take(x.at, this.tick); if (s < 0) return;
        const origin = [SUN * (s % SUNS[0]), SUN * (Math.floor(s / SUNS[0]) % SUNS[0]), SUN * Math.floor(s / SUNS[0] ** 2)]; [near.beam, near.soft, near.flow].forEach((d, k) => { this.device.queue.writeTexture({ texture: this.near[k]!, origin }, d.subarray(256 * q, 256 * q + 256), { bytesPerRow: (k < 2 ? 8 : 4) * SUN, rowsPerImage: SUN }, [SUN, SUN, SUN]); });
      });
      this.busy = false; this.serve(); this.again();
    }, (e: unknown) => { if (name !== this.of) return; this.busy = false; this.wants.clear(); this.dark.clear(); this.anew.clear(); noteFault('Clouds close by could not be laid.', String(e)); });
  }
  /** Levels whose cells have changed since their light was last solved; layers of light of each level, from the pass. */
  private readonly moved = new Set<number>(); sunLayers: number[] = [];
  private put(at: number, w: Uint32Array<ArrayBuffer>): void {
    if (!w.some(x => x !== 0)) { this.put_(at, 1); return; }
    const s = this.clouds.take(at, this.tick); if (s < 0) return; this.relight(at);
    this.device.queue.writeTexture({ texture: this.cells!, origin: this.origin(s) }, w, { bytesPerRow: 32, rowsPerImage: 8 }, [8, 8, 8]);
  }
  /** Light that was solved without this block of cloud is solved again, once no cloud is waited for. */
  private relight(at: number): void {
    let l = LEVELS.length - 1; while (at < PLACES.of[l]!.fine) l--; const L = LEVELS[l]!, [x, y, h] = middle(L, at - PLACES.of[l]!.fine), n = L.sn / SUN, nz = Math.ceil(this.sunLayers[l]! / SUN), a = Math.floor((x / L.cell / L.n + .5) * n), b = Math.floor((y / L.cell / L.n + .5) * n), k = Math.floor((this.below[l]! + h * L.sz) / SUN);
    for (let j = b - 1; j <= b + 1; j++) for (let i = a - 1; i <= a + 1; i++) for (let q = k - 1; q <= k + 1; q++) if (i >= 0 && j >= 0 && q >= 0 && i < n && j < n && q < nz) { const w = PLACES.of[l]!.sun + (j * n + i) * nz + q; if (this.sunny.used.has(w)) this.anew.add(w); }
  }
  /** Layers of light under the clouds, of each level. */
  below: number[] = [];
  /** New blocks come in over the wide ones, `seconds` further. */
  step(seconds: number): void { this.clouds.step(seconds / IN_S); this.sunny.step(seconds / IN_S * 2); }
  private close_(): void {
    this.worker.drop(); if (this.of) retire(this.device, this.cells, this.pages, this.lumps, this.gas, this.blocks, this.asked, ...this.near, ...this.lights); this.near = []; this.cells = this.pages = this.lumps = null; this.gas = null; this.lights = []; this.light = []; this.head = null; this.of = '';
    this.words.fill(0); this.clouds.clear(); this.sunny.clear(); this.dark.clear(); this.anew.clear(); this.moved.clear(); this.wants.clear(); this.busy = this.reading = this.closeReady = false; this.changed = true;
  }
  destroy(): void { this.close_(); }
}

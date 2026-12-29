/** The makers of cloud/planet-clouds-4 (core/), run as wasm: climate, fine weather page, maps of cloud. This file only asks them; core/src/door.rs says what each answer holds. */
import { wasmCore } from '../engine/wasm';
import type { SheetAt, V3 } from './march/sky';

/** As the old pictures had them: cells round the climate, days of spin up, cells round the fine weather page. */
export const CELLS = 192, DAYS = 26, FINE_WIDE = 2048;
export interface Core {
  memory: WebAssembly.Memory; at(): number; size(): number; room(n: number): number;
  like(radius: number, omega: number, g: number, p0: number, warmer: number): void;
  begin(world: number, nx: number, days: number, seed: number): void; spin(steps: number): number; wake(world: number, nx: number, days: number): void; run(steps: number): number;
  sky(world: number, cells: number, w: number, hours: number): void; fine(): void; fill(): void; flow(x: number, y: number, z: number): void;
  word(x: number, y: number, z: number): void; inputs(x: number, y: number, z: number, half: number, size: number, from: number, to: number): void; columns(x: number, y: number, z: number, half: number, size: number, from: number, to: number): void; lay(x: number, y: number, z: number, half: number, size: number): void; bare(): void; grow(x: number, y: number, z: number, half: number, cells: number, top: number, storms: number): void; grown(from: number, to: number): void; grown_foot(): void; aside(): void; stock(x: number, y: number, z: number, half: number, cells: number, top: number, storms: number): void; unstock(): void; stock_foot(i: number): void; brick(i: number, size: number, x: number, y: number, z: number): void; shine(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, wide: number, top: number, cells: number, levels: number): void; shone(level: number, what: number): void; shone_at(): void; leave(ax: number, ay: number, az: number, near: number, bx: number, by: number, bz: number, far: number): void; storms(): void; stormy(x: number, y: number, z: number, half: number, size: number, x0: number, y0: number, across: number): void; light_table(kind: number): void; light_check(kind: number, cells: number, height: number, bearing: number, rays: number): void; whole_sky(world: number, seconds: number): void; whole_layers(world: number, seconds: number): void; whole_roof(world: number, seconds: number, x: number, y: number): void; whole_plans(world: number, seconds: number): void; whole_page(world: number, seconds: number, layer: number, ring: number, row: number, end: number): void; packed(i: number, j0: number, j1: number): void; spans(i: number): void; lumps(): void;
}
const core = wasmCore<Core>('weather', () => new URL('./weather.wasm', import.meta.url), 'b6d9fe6729f2');
/** Version of what makes the weather. Climates kept between visits go by it. */
export const WEATHER_MAKER = core.version;
/** A hurricane: its middle and how far it reaches at most, km. */
export interface Storm { c: V3; reachKm: number }
/** Texels of a square that hurricanes touch: first texel and length of each run, and 24 numbers for each texel. */
export interface Stormy { runs: [number, number][]; columns: Float32Array<ArrayBuffer> }
/** A block of clouds to grow: about a place, half km each way in `cells`, up to `topKm`; the towers of storms, or heaps. */
export interface GrowAt { c: V3; half: number; cells: number; topKm: number; storms: boolean }
/** Such a block as march/towers.wgsl reads it: two halves a cell, level by level, and the foot under each column. `reachKm`: the clouds it took stand so near its middle; `count` of them. */
export interface GrownBlock { cells: number; levels: number; words: Uint32Array<ArrayBuffer>; foot: Float32Array<ArrayBuffer>; reachKm: number; count: number }
/** What the land about a place says to the clouds there (core/src/word.rs, of cloud/one-world-2): a breeze and wind at the ice against that below, m/s east and north; a squall line by its place, km east and north, its bearing, half its length, half its width, km, and its rain, mm a day; mean heights of the ground, m, `cells` a side of `cellM`, south row first. */
export interface Word { c: V3; gain?: number; breeze?: readonly [number, number]; shear?: readonly [number, number]; squall?: readonly [number, number, number, number, number, number]; cells?: number; cellM?: number; heights?: Float32Array }
/** Such a block not yet poured (core/src/grow.rs `Stock`): bricks of 16 cells, of the finest size `n` each way from `lo` on, counted from its middle and from the ground; `held`: those that a cloud may touch. */
export interface StockAt { id: number; cells: number; levels: number; cellKm: number; n: V3; lo: V3; held: Uint8Array<ArrayBuffer>; foot: Float32Array<ArrayBuffer>; reachKm: number; count: number; puffs: number }
/** One brick: 18 cells a side, the outer ones its neighbours', two halves each as in `GrownBlock`; and the greatest depth in it, km, below 0 where no cloud is. */
export interface Brick { most: number; words: Uint32Array<ArrayBuffer> }
/** The light of grown clouds: a grid about a place, half km each way in `cells`, `topKm` high in `levels`, and a wider one round it; the way to the star, planet axes. */
export interface ShineAt { c: V3; half: number; cells: number; topKm: number; levels: number; star: V3 }
/** That light as march/shine.wgsl reads it (core/src/door.rs `shone`), for the fine grid and the wide one: its shape, its cells, the depth toward the star, the clear air's own; how drops and ice turn light, and six sets of four numbers of theirs. `passes`: of each grid, and its change at the end. */
export interface ShoneGrid { shape: Float32Array<ArrayBuffer>; light: Uint32Array<ArrayBuffer>; deep: Uint32Array<ArrayBuffer>; clear: Float32Array<ArrayBuffer> }
export interface Shone { grids: ShoneGrid[]; turns: Uint32Array<ArrayBuffer>; kinds: Float32Array<ArrayBuffer>; passes: Float32Array<ArrayBuffer> }
export type Like = readonly [radiusM: number, omega: number, gravity: number, pressure: number, warmer: number];
export class Weather {
  private readonly c: Core;
  /** Each has a core of its own: a climate, its sky and another world's do not share memory. */
  constructor() { this.c = core.own(); }
  private put(...parts: Float32Array[]): void { const n = parts.reduce((s, a) => s + a.length, 0), at = this.c.room(n); let o = at; for (const a of parts) { new Float32Array(this.c.memory.buffer, o, a.length).set(a); o += 4 * a.length; } }
  private out(): Float32Array<ArrayBuffer> { return new Float32Array(this.c.memory.buffer, this.c.at(), this.c.size()).slice(); }
  /** The state from which the last two days follow (door.rs `spin`): long work, in short pieces, between which others may ask. */
  *climate(land: Float32Array, like: Like, seed: number, cells = CELLS, days = DAYS): Generator<number, Float32Array<ArrayBuffer>> {
    this.c.like(...like); this.put(land); this.c.begin(0, cells, days, seed);
    for (;;) { const done = this.c.spin(1); if (done >= 1) return this.out(); yield done; }
  }
  /** The last two days, from a state made here or shipped: what the fine page is made from. */
  *history(state: Float32Array, like: Like, cells = CELLS, days = DAYS): Generator<number, Float32Array<ArrayBuffer>> {
    this.c.like(...like); this.put(state); this.c.wake(0, cells, days);
    for (;;) { const done = this.c.run(1); if (done >= 1) return this.out(); yield done; }
  }
  /** The sky of that weather. `fine`: its fine page, if it was made before; it is given back. */
  sky(history: Float32Array, land: Float32Array, like: Like, hours: number, fine?: Float32Array, cells = CELLS, wide = FINE_WIDE): Float32Array<ArrayBuffer> | null {
    this.c.like(...like); this.put(history, land); this.c.sky(0, cells, wide, hours);
    if (fine) { this.put(fine); this.c.fill(); return null; }
    this.c.fine(); return this.out();
  }
  storms(): Storm[] { this.c.storms(); const v = this.out(); return Array.from({ length: v.length / 4 }, (_, i) => ({ c: [v[4 * i]!, v[4 * i + 1]!, v[4 * i + 2]!], reachKm: v[4 * i + 3]! })); }
  stormy(s: { c: V3; half: number; size: number }, x: number, y: number, across: number): Stormy { this.c.stormy(...s.c, s.half, s.size, x, y, across); const v = this.out(), n = v[0]!; return { runs: Array.from({ length: n }, (_, i) => [v[1 + 2 * i]!, v[2 + 2 * i]!]), columns: v.slice(1 + 2 * n) }; }
  flow(c: V3): V3 { this.c.flow(...c); const v = this.out(); return [v[0]!, v[1]!, v[2]!]; }
  /** Clouds grown from their cause (core/src/grow.rs), at the hour of this sky. */
  grow(q: GrowAt): GrownBlock {
    this.c.grow(...q.c, q.half, q.cells, q.topKm, Number(q.storms)); const v = this.out(), levels = v[1]!, plane = q.cells * q.cells, words = new Uint32Array(plane * levels);
    // Level by level: the core holds the block once and never a copy of it.
    for (let k = 0; k < levels; k++) { this.c.grown(k, k + 1); words.set(new Uint32Array(this.c.memory.buffer, this.c.at(), plane), k * plane); }
    this.c.grown_foot(); return { cells: q.cells, levels, words, foot: this.out(), reachKm: v[5]!, count: v[3]! };
  }
  /** The old light over the blocks that `aside` has kept, heaps first. `tables`: of the air, of drops and of the air's own light (weather/worlds/whole-*.bin). */
  shine(q: ShineAt, tables: readonly ArrayBuffer[]): Shone {
    [0, 1, 4].forEach((k, i) => { this.put(new Float32Array(tables[i]!)); this.c.light_table(k); });
    this.c.shine(...q.c, ...q.star, q.half, q.topKm, q.cells, q.levels); const passes = this.out(), get = (l: number, what: number) => { this.c.shone(l, what); return this.out(); };
    return { passes, grids: [0, 1].map(l => ({ shape: get(l, 3), light: new Uint32Array(get(l, 0).buffer), deep: new Uint32Array(get(l, 1).buffer), clear: get(l, 2) })), turns: new Uint32Array(get(0, 4).buffer), kinds: get(0, 5) };
  }
  /** What the page pass reads of each texel, 41 numbers, and the core's own columns, 24: for the checks of the passes. */
  inputs(s: SheetAt): Float32Array<ArrayBuffer> { this.c.inputs(...s.c, s.half, s.size, 0, s.size); return this.out(); }
  columns(s: SheetAt): Float32Array<ArrayBuffer> { this.c.columns(...s.c, s.half, s.size, 0, s.size); return this.out(); }
  /** From now on; none: no more. The heights as they count come back, km. */
  word(w: Word | null): Float32Array<ArrayBuffer> { if (!w) { this.c.room(0); this.c.word(0, 0, 1); return new Float32Array(0); } const n = w.heights ? w.cells! : 0; this.put(new Float32Array([w.gain ?? 1, ...(w.breeze ?? [0, 0]), ...(w.shear ?? [0, 0]), ...(w.squall ?? [0, 0, 0, 1, 1, 0]), n, w.cellM ?? 1]), w.heights ?? new Float32Array(0)); this.c.word(...w.c); return this.out(); }
  /** The clouds of a block as puffs, from which `brick` pours any part. */
  stock(q: GrowAt): StockAt {
    this.c.stock(...q.c, q.half, q.cells, q.topKm, Number(q.storms)); const o = this.out(), id = o[6]!; this.c.stock_foot(id);
    return { id, cells: o[0]!, levels: o[1]!, cellKm: o[2]!, count: o[3]!, puffs: o[4]!, reachKm: o[5]!, n: [o[7]!, o[8]!, o[9]!], lo: [o[10]!, o[11]!, o[12]!], held: Uint8Array.from(o.subarray(13)), foot: this.out() };
  }
  unstock(): void { this.c.unstock(); }
  /** `size`: cells of the finest that one of its cells is wide. */
  brick(id: number, size: number, x: number, y: number, z: number): Brick { this.c.brick(id, size, x, y, z); const o = this.out(); return { most: o[0]!, words: new Uint32Array(o.buffer, 4, o.length - 1).slice() }; }
  /** What the old march sees of that light at places in it (door.rs `shone_at`): for the check of the shader. */
  lookAt(asked: Float32Array): Float32Array<ArrayBuffer> { this.put(asked); this.c.shone_at(); return this.out(); }
  /** Keeps the block just grown for the light. */
  aside(): void { this.c.aside(); }
  /** What is grown is left out where hurricanes touch a page, whose columns come from here (`stormy`). */
  leave(heaps: { c: V3; km: number } | null, storms: { c: V3; km: number } | null): void { this.c.leave(...(heaps?.c ?? [0, 0, 1] as V3), heaps?.km ?? 0, ...(storms?.c ?? [0, 0, 1] as V3), storms?.km ?? 0); }
  /** Maps of cloud, finest first, in the words of march/field.wgsl, and their clear tables. */
  sheets(at: readonly { c: V3; half: number; size: number }[]): { words: Uint32Array<ArrayBuffer>; spans: Float32Array<ArrayBuffer> }[] {
    this.c.bare(); for (const s of at) this.c.lay(...s.c, s.half, s.size);
    return at.map((s, i) => { this.c.packed(i, 0, s.size); const words = new Uint32Array(this.out().buffer); this.c.spans(i); return { words, spans: this.out() }; });
  }
  lumps(): Float32Array<ArrayBuffer> { this.c.lumps(); return this.out(); }
}
/** Name of a climate on the shelf (engine/shelf.ts): the maker, the world's record and seed. */
export const climateName = (key: string) => `weather|${WEATHER_MAKER}|${CELLS}|${DAYS}|${key}`;

/** A state as it is shipped: the bytes of its numbers by their place, then deflated; that alone takes it from 3.2 to 2.1 MB. Nothing is rounded. */
export function byPlace(a: Float32Array): Uint8Array<ArrayBuffer> { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), n = a.length, o = new Uint8Array(4 * n); for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) o[k * n + i] = b[4 * i + k]!; return o; }
export function fromPlace(b: Uint8Array): Float32Array<ArrayBuffer> { const n = b.length / 4, o = new Uint8Array(4 * n); for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) o[4 * i + k] = b[k * n + i]!; return new Float32Array(o.buffer); }
export const packState = async (a: Float32Array): Promise<ArrayBuffer> => new Response(new Blob([byPlace(a)]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
export const openState = async (b: ArrayBuffer): Promise<Float32Array<ArrayBuffer>> => fromPlace(new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()));

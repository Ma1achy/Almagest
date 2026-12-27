/** The makers of cloud/planet-clouds-4 (core/), run as wasm: climate, fine weather page, maps of cloud. This file only asks them; core/src/door.rs says what each answer holds. */
import { wasmCore } from '../../core/wasm';
import type { V3 } from './march/sky';

/** As the old pictures had them: cells round the climate, days of spin up, cells round the fine weather page. */
export const CELLS = 192, DAYS = 26, FINE_WIDE = 2048;
export interface Core {
  memory: WebAssembly.Memory; at(): number; size(): number; room(n: number): number;
  like(radius: number, omega: number, g: number, p0: number, warmer: number): void;
  begin(world: number, nx: number, days: number, seed: number): void; spin(steps: number): number; wake(world: number, nx: number, days: number): void; run(steps: number): number;
  sky(world: number, cells: number, w: number, hours: number): void; fine(): void; fill(): void; flow(x: number, y: number, z: number): void;
  lay(x: number, y: number, z: number, half: number, size: number): void; bare(): void; storms(): void; stormy(x: number, y: number, z: number, half: number, size: number, x0: number, y0: number, across: number): void; light_table(kind: number): void; light_check(kind: number, cells: number, height: number, bearing: number, rays: number): void; whole_sky(world: number, seconds: number): void; whole_layers(world: number, seconds: number): void; whole_roof(world: number, seconds: number, x: number, y: number): void; whole_plans(world: number, seconds: number): void; whole_page(world: number, seconds: number, layer: number, ring: number, row: number, end: number): void; packed(i: number, j0: number, j1: number): void; spans(i: number): void; lumps(): void;
}
const core = wasmCore<Core>('weather', () => new URL('./weather.wasm', import.meta.url), '5dc49656fa97');
/** Version of what makes the weather. Climates kept between visits go by it. */
export const WEATHER_MAKER = core.version;
/** A hurricane: its middle and how far it reaches at most, km. */
export interface Storm { c: V3; reachKm: number }
/** Texels of a square that hurricanes touch: first texel and length of each run, and 24 numbers for each texel. */
export interface Stormy { runs: [number, number][]; columns: Float32Array<ArrayBuffer> }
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
  /** Maps of cloud, finest first, in the words of kinds/weather/march/field.wgsl, and their clear tables. */
  sheets(at: readonly { c: V3; half: number; size: number }[]): { words: Uint32Array<ArrayBuffer>; spans: Float32Array<ArrayBuffer> }[] {
    this.c.bare(); for (const s of at) this.c.lay(...s.c, s.half, s.size);
    return at.map((s, i) => { this.c.packed(i, 0, s.size); const words = new Uint32Array(this.out().buffer); this.c.spans(i); return { words, spans: this.out() }; });
  }
  lumps(): Float32Array<ArrayBuffer> { this.c.lumps(); return this.out(); }
}
/** Name of a climate on the shelf (engine/memory/shelf.ts): the maker, the world's record and seed. */
export const climateName = (key: string) => `weather|${WEATHER_MAKER}|${CELLS}|${DAYS}|${key}`;

/** A state as it is shipped: the bytes of its numbers by their place, then deflated; that alone takes it from 3.2 to 2.1 MB. Nothing is rounded. */
export function byPlace(a: Float32Array): Uint8Array<ArrayBuffer> { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), n = a.length, o = new Uint8Array(4 * n); for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) o[k * n + i] = b[4 * i + k]!; return o; }
export function fromPlace(b: Uint8Array): Float32Array<ArrayBuffer> { const n = b.length / 4, o = new Uint8Array(4 * n); for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) o[4 * i + k] = b[k * n + i]!; return new Float32Array(o.buffer); }
export const packState = async (a: Float32Array): Promise<ArrayBuffer> => new Response(new Blob([byPlace(a)]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
export const openState = async (b: ArrayBuffer): Promise<Float32Array<ArrayBuffer>> => fromPlace(new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()));

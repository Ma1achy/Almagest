// source: cloud/planet-clouds-4
import { madeRecord } from '../../../core/loading/maker-request';
import { wasmCore } from '../../../core/loading/wasm';
import type { Vector3 } from './march/sky';

export const CELLS = 192, DAYS = 26, FINE_WIDE = 2048;
export interface Core {
  parcel?(key: number, xKm: number, yKm: number, zKm: number, heightKm: number, cellKm: number, ageH: number): number;
  air_room?(words: number): number;
  air_ptr?(): number;
  air_pack?(index: number): number;
  air_begin?(nodes: number, angles: number, order: number): number;
  air_step?(): number;
  air_close?(): number;
  air_ice?(radiusRad: number, samples: number): number;
  air_cells?(index: number, width: number, height: number, cellM: number, layerM: number, sea: number): number;
  air_rays?(index: number, heightM: number, pixelRad: number, disc: number, paths: number, seed: number): number;
  air_surface?(index: number, heightM: number): number;
  memory: WebAssembly.Memory; at(): number; size(): number; room(n: number): number;
  like(radius: number, omega: number, g: number, p0: number, warmer: number): void;
  begin(world: number, nx: number, days: number, seed: number): number; spin(steps: number): number; wake(world: number, nx: number, days: number): number; run(steps: number): number;
  sky(world: number, cells: number, w: number, hours: number, steady?: number): number; fine(): number; fill(): number; flow(x: number, y: number, z: number): number;
  lay(x: number, y: number, z: number, half: number, size: number, cutKm: number): number; bare(): number; storms(): number; stormy(x: number, y: number, z: number, half: number, size: number, x0: number, y0: number, across: number): number; light_table(kind: number): number; light_check(kind: number, cells: number, height: number, bearing: number, rays: number): number; whole_sky(world: number, seconds: number): number; whole_layers(world: number, seconds: number): number; whole_roof(world: number, seconds: number, x: number, y: number): number; whole_plans(world: number, seconds: number): number; whole_page(world: number, seconds: number, layer: number, ring: number, row: number, end: number): number; packed(i: number, j0: number, j1: number): number; spans(i: number): number; lumps(): void;
  relief_set(cx: number, cy: number, cz: number, half: number, nx: number, datum: number, carveK: number): number;
  relief_cast(sx: number, sy: number, sz: number): number;
  relief_wave(wx: number, wy: number, damp: number): number;
  relief_data(part: number): number;
  relief_z(dx: number, dy: number, dz: number): number;
  fog_solve(q: number, clock: number, sx: number, sy: number, sz: number): number;
  fog_data(part: number): number;
  storm_seeds(cx: number, cy: number, cz: number, reachKm: number): number;
  begin_page(cx: number, cy: number, cz: number, halfKm: number, size: number, cutKm: number): number;
  take_page(cx: number, cy: number, cz: number, halfKm: number, size: number): number;
  page_cells(cx: number, cy: number, cz: number, halfKm: number, size: number, dx: number, dy: number, dz: number, first: number, end: number): number;
  trace_cells(): number;
  use_cells(count: number): number;
  first_row(first: number): number;
  page_limits(): number;
  join_limits(size: number): number;
  page_rows(rows: number): number;
  end_page(): number;
  fine_page(cx: number, cy: number, cz: number, halfKm: number, size: number, dx: number, dy: number, dz: number): number;
  fine_about(cx: number, cy: number, cz: number, reachKm: number): number;
  vox_clear(): number;
  vox_grow(cx: number, cy: number, cz: number, half: number, nx: number, top: number, nearKm: number, farKm: number, leastKm: number, stormsOnly: number): number;
  vox_data(idx: number, part: number): number;
  sunvol_build(cx: number, cy: number, cz: number, half: number, nx: number, nz: number, top: number, sx: number, sy: number, sz: number): number;
  page_load(cx: number, cy: number, cz: number, half: number, size: number): number;
  sky_sample(): number;
}
const core = wasmCore<Core>('weather', () => new URL('./weather.wasm', import.meta.url), 'f0de575846fb');
export { core as weatherCore };
export const WEATHER_MAKER = core.version;
export interface Storm { c: Vector3; reachKm: number }
export function readStorms(values: Float32Array): Storm[] {
  return Array.from({ length: values.length / 4 }, (_, i) => ({
    c: [values[4 * i]!, values[4 * i + 1]!, values[4 * i + 2]!], reachKm: values[4 * i + 3]!,
  }));
}
export interface Stormy { cyclones: Float32Array<ArrayBuffer> }
export type Like = readonly [radiusM: number, omega: number, gravity: number, pressure: number, warmer: number];
export class Weather {
  private readonly c: Core;
  constructor() { this.c = core.own(); }
  private put(...parts: Float32Array[]): void { const n = parts.reduce((s, a) => s + a.length, 0), at = this.c.room(n); let o = at; for (const a of parts) { new Float32Array(this.c.memory.buffer, o, a.length).set(a); o += 4 * a.length; } }
  private out(): Float32Array<ArrayBuffer> { return new Float32Array(this.c.memory.buffer, this.c.at(), this.c.size()).slice(); }
  *climate(land: Float32Array, like: Like, seed: number, cells = CELLS, days = DAYS): Generator<number, Float32Array<ArrayBuffer>> {
    this.c.like(...like); this.put(land); madeRecord(this.c.begin(0, cells, days, seed), 'weather begin');
    for (;;) { const done = madeRecord(this.c.spin(1), 'weather spin'); if (done >= 1) return this.out(); yield done; }
  }
  *history(state: Float32Array, like: Like, cells = CELLS, days = DAYS): Generator<number, Float32Array<ArrayBuffer>> {
    this.c.like(...like); this.put(state); madeRecord(this.c.wake(0, cells, days), 'weather wake');
    for (;;) { const done = madeRecord(this.c.run(1), 'weather run'); if (done >= 1) return this.out(); yield done; }
  }
  sky(history: Float32Array, land: Float32Array, like: Like, hours: number, fine?: Float32Array, cells = CELLS, wide = FINE_WIDE): Float32Array<ArrayBuffer> | null {
    this.c.like(...like); this.put(history, land); madeRecord(this.c.sky(0, cells, wide, hours), 'weather sky');
    if (fine) { this.put(fine); madeRecord(this.c.fill(), 'weather fill'); return null; }
    madeRecord(this.c.fine(), 'weather fine'); return this.out();
  }
  storms(): Storm[] { madeRecord(this.c.storms(), 'weather storms'); return readStorms(this.out()); }
  stormy(s: { c: Vector3; half: number; size: number }, x: number, y: number, across: number): Stormy { madeRecord(this.c.stormy(...s.c, s.half, s.size, x, y, across), 'weather stormy'); return { cyclones: this.out() }; }
  flow(c: Vector3): Vector3 { madeRecord(this.c.flow(...c), 'weather flow'); const v = this.out(); return [v[0]!, v[1]!, v[2]!]; }
  sheets(at: readonly { c: Vector3; half: number; size: number }[]): { words: Uint32Array<ArrayBuffer>; spans: Float32Array<ArrayBuffer> }[] {
    madeRecord(this.c.bare(), 'weather bare'); for (const s of at) madeRecord(this.c.lay(...s.c, s.half, s.size, 0), 'weather lay');
    return at.map((s, i) => { madeRecord(this.c.packed(i, 0, s.size), 'weather packed'); const words = new Uint32Array(this.out().buffer); madeRecord(this.c.spans(i), 'weather spans'); return { words, spans: this.out() }; });
  }
  lumps(): Float32Array<ArrayBuffer> { this.c.lumps(); return this.out(); }
}
export const climateName = (key: string) => `weather|${WEATHER_MAKER}|${CELLS}|${DAYS}|${key}`;

export function byPlace(a: Float32Array): Uint8Array<ArrayBuffer> { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), n = a.length, o = new Uint8Array(4 * n); for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) o[k * n + i] = b[4 * i + k]!; return o; }
export function fromPlace(b: Uint8Array): Float32Array<ArrayBuffer> { const n = b.length / 4, o = new Uint8Array(4 * n); for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) o[4 * i + k] = b[k * n + i]!; return new Float32Array(o.buffer); }
export const packState = async (a: Float32Array): Promise<ArrayBuffer> => new Response(new Blob([byPlace(a)]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
export const openState = async (b: ArrayBuffer): Promise<Float32Array<ArrayBuffer>> => fromPlace(new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()));

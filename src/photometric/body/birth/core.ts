/** The disc's core in Rust (core/): the dust of one system row by row, and light scattered many times in it. This file only asks it. Build: see core/Cargo.toml, then copy planet-disc.wasm here. */
import { wasmCore } from '../../../engine/wasm';
import { recordOf, type Birth, type Cells, type Flow } from './record';

interface Core {
  memory: WebAssembly.Memory; room(n: number): number; at(): number; size(): number;
  scene(): void; scene_row(j: number, nr: number, scale: number, fr: number, ft: number, ff: number): void; scene_map(which: number): number;
  coarse(): void; fly(packets: number, seed: number): void; finish(packets: number, second: number): void;
}
export const CORE = wasmCore<Core>('planet-disc', () => new URL('./planet-disc.wasm', import.meta.url), 'cf20d7c6b0fc');
const put = (c: Core, v: ArrayLike<number>) => { const p = c.room(v.length); new Float64Array(c.memory.buffer, p, v.length).set(v); };
const out = (c: Core) => { const p = c.at(); return c.memory.buffer.slice(p, p + c.size()); };

const half = (h: number): number => { const s = h & 0x8000 ? -1 : 1, e = h >> 10 & 31, m = h & 1023; return s * (e === 31 ? m ? NaN : Infinity : e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24); };
const halves = (b: ArrayBuffer, at: number, n: number) => Float32Array.from(new Uint16Array(b, at, n), half);
/** A file of flow/ (tools/birth/pack-flows.py). */
export function readFlow(b: ArrayBuffer): Flow {
  const h = new Float64Array(b, 0, 7), [nr, nf, nt, nq, edge, cavity, np] = [...h] as [number, number, number, number, number, number, number], p = new Float64Array(b, 56, 3 * np), rc = new Float64Array(b, 56 + 24 * np, nr).slice(), o = 56 + 24 * np + 8 * nr, n = nr * nf;
  return { nr, nf, nt, nq, edge, cavity: cavity > 0, planets: Array.from({ length: np }, (_, i) => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!]), rc, s: halves(b, o, n), d: halves(b, o + 2 * n, n), t: halves(b, o + 4 * n, nt * nq) };
}
/** What the core lays a system out from. */
export function sceneNumbers(b: Birth, c: Cells, f: Flow | null): Float64Array<ArrayBuffer> {
  return Float64Array.from([...recordOf(b), b.r0, b.rmax, ...c.shape, c.octaves, b.streams.length, b.streams[0]?.length ?? 0, ...f ? [f.nr, f.nf, f.nt, f.nq, f.edge, +f.cavity, b.blur ?? 0, f.planets.length] : [0, 0, 0, 0, 0, 0, 0, 0], +!!b.second,
    ...f ? f.planets.flat() : [], ...f?.rc ?? [], ...b.streams.flat(2), ...f ? [...f.s, ...f.d, ...f.t] : []]);
}
let laid: unknown = null, copied: unknown = null;
/** Lays the system out once for each block of numbers. */
const scened = (c: Core, numbers: Float64Array) => { if (laid !== numbers) { put(c, numbers); c.scene(); laid = numbers; } };
/** One row of latitude: `cells` as half floats of `scale` times (scale 0: as they are, 32 bits), and its share of the coarse copy. */
export function rowOf(numbers: Float64Array, j: number, nr: number, scale: number, by: Cells['by'], wide: number): { cells: Uint16Array<ArrayBuffer> | Float32Array<ArrayBuffer>; sums: Float64Array<ArrayBuffer> } {
  return CORE.ask(c => {
    scened(c, numbers); c.scene_row(j, nr, scale, ...by);
    const b = out(c), n = nr * wide * 4, cells = scale > 0 ? new Uint16Array(b, 0, n) : new Float32Array(b, 0, n), from = Math.ceil(cells.byteLength / 8) * 8;
    return { cells: cells.slice() as Uint16Array<ArrayBuffer> | Float32Array<ArrayBuffer>, sums: new Float64Array(b, from).slice() };
  });
}
export const mapOf = (numbers: Float64Array, which: 'gas' | 'sand'): { rows: number; map: Float32Array<ArrayBuffer> } => CORE.ask(c => { scened(c, numbers); const rows = c.scene_map(which === 'gas' ? 0 : 1); return { rows, map: new Float32Array(out(c)) }; });
/** The coarse copy in numbers: `sums` of all fine rows are added up over each `by[1]` of them. */
export function coarseNumbers(b: Birth, c: Cells, sums: readonly Float64Array[]): Float64Array<ArrayBuffer> {
  const ft = c.by[1], n = sums[0]!.length, nt = Math.floor(c.shape[1] / ft), all = new Float64Array(8 + nt * n); all.set([...c.shape, ...c.by, b.r0, Math.log(b.rmax / b.r0) / c.shape[0]]);
  for (let j = 0; j < nt * ft; j++) { const o = 8 + Math.floor(j / ft) * n, s = sums[j]!; for (let i = 0; i < n; i++) all[o + i]! += s[i]!; }
  return all;
}
const copy = (c: Core, numbers: Float64Array) => { if (copied !== numbers) { put(c, numbers); c.coarse(); copied = numbers; } };
/** A share of the packets at one wavelength. `optics`: k_abs, k_sca, g of small and of medium grains, cm2/g. */
export const flyOf = (coarse: Float64Array, optics: readonly number[], packets: number, seed: number): Float64Array<ArrayBuffer> => CORE.ask(c => { copy(c, coarse); put(c, optics); c.fly(packets, seed); return new Float64Array(out(c)); });
/** The table of light the march reads, from the added sums of three bands: ln J of each, then flux over J outward, along theta, round. */
export const finishOf = (coarse: Float64Array, flown: Float64Array, packets: number, second = false): Float32Array<ArrayBuffer> => CORE.ask(c => { copy(c, coarse); put(c, flown); c.finish(packets, +second); return new Float32Array(out(c)); });
/** Threads of the old program, each with its own chain of random numbers, and the first one's seed. */
export const THREADS = 4, SEED = 11;

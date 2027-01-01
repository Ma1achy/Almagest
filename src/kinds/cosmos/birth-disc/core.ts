import { madeRecord } from '../../../core/loading/maker-request';
import { wasmCore } from '../../../core/loading/wasm';
import { recordOf, type Birth, type Cells, type Flow } from '../../../makers/cosmos/discs/planet-forming-disc';
import type { FieldDisc } from '../../../universe/systems/discs/field';

interface Core {
  memory: WebAssembly.Memory; room(n: number): number; at(): number; size(): number;
  scene(): number; scene_row(j: number, nr: number, scale: number, fr: number, ft: number, ff: number): number; sand_row(): number;
  spread(): number; spread_row(j: number, nr: number, scale: number, fr: number, ft: number, ff: number): number;
  coarse(): number; fly(packets: number, seed: number): number; finish(packets: number, second: number): number;
  field(): number; field_at(): number;
}
export const CORE = wasmCore<Core>('planet-disc', () => new URL('./planet-disc.wasm', import.meta.url), '32bb69bc9a8e');
const put = (c: Core, v: ArrayLike<number>) => { const p = c.room(v.length); new Float64Array(c.memory.buffer, p, v.length).set(v); };
const out = (c: Core) => { const p = c.at(); return c.memory.buffer.slice(p, p + c.size()); };

const half = (h: number): number => { const s = h & 0x8000 ? -1 : 1, e = h >> 10 & 31, m = h & 1023; return s * (e === 31 ? m ? NaN : Infinity : e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24); };
const halves = (b: ArrayBuffer, at: number, n: number) => Float32Array.from(new Uint16Array(b, at, n), half);
// source: tools/studies/birth/pack-flows.py
export function readFlow(b: ArrayBuffer): Flow {
  const h = new Float64Array(b, 0, 7), [nr, nf, nt, nq, edge, cavity, np] = [...h] as [number, number, number, number, number, number, number], p = new Float64Array(b, 56, 3 * np), rc = new Float64Array(b, 56 + 24 * np, nr).slice(), o = 56 + 24 * np + 8 * nr, n = nr * nf;
  return { nr, nf, nt, nq, edge, cavity: cavity > 0, planets: Array.from({ length: np }, (_, i) => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!]), rc, s: halves(b, o, n), d: halves(b, o + 2 * n, n), t: halves(b, o + 4 * n, nt * nq) };
}
export function sceneNumbers(b: Birth, c: Cells, f: Flow | null): Float64Array<ArrayBuffer> {
  return Float64Array.from([...recordOf(b), b.r0, b.rmax, ...c.shape, c.octaves, b.streams.length, b.streams[0]?.length ?? 0, ...f ? [f.nr, f.nf, f.nt, f.nq, f.edge, +f.cavity, b.blur ?? 0, f.planets.length] : [0, 0, 0, 0, 0, 0, 0, 0], +!!b.second,
    ...f ? f.planets.flat() : [], ...f?.rc ?? [], ...b.streams.flat(2), ...f ? [...f.s, ...f.d, ...f.t] : []]);
}
let laid: unknown = null, copied: unknown = null;
const scened = (c: Core, numbers: Float64Array) => { if (laid !== numbers) { put(c, numbers); madeRecord(c.scene(), 'disc scene'); laid = numbers; } };
export interface DiscRow { readonly cells: Uint16Array<ArrayBuffer> | Float32Array<ArrayBuffer>; readonly sums: Float64Array<ArrayBuffer> }
function rowTold(c: Core, n: number, scale: number): DiscRow {
  const b = out(c), cells = scale > 0 ? new Uint16Array(b, 0, n) : new Float32Array(b, 0, n), from = Math.ceil(cells.byteLength / 8) * 8;
  return { cells: cells.slice() as DiscRow['cells'], sums: new Float64Array(b, from).slice() };
}
export const rowOf = (numbers: Float64Array, j: number, nr: number, scale: number, by: Cells['by'], wide: number): DiscRow =>
  CORE.ask(c => { scened(c, numbers); madeRecord(c.scene_row(j, nr, scale, ...by), 'disc scene row'); return rowTold(c, nr * wide * 4, scale); });
export const sandOf = (numbers: Float64Array): Uint16Array<ArrayBuffer> => CORE.ask(c => { scened(c, numbers); madeRecord(c.sand_row(), 'disc sand row'); return new Uint16Array(out(c)); });
// source: rust/src/spread.rs, a disc told by belts, or by the laws of field.rs where it has none
export const spreadNumbers = (r0: number, rmax: number, { shape }: Cells, belts: readonly (readonly number[])[]): Float64Array<ArrayBuffer> => Float64Array.from([r0, rmax, ...shape, belts.length, ...belts.flat()]);
export const fieldRowNumbers = ({ p, gaps }: FieldDisc): Float64Array<ArrayBuffer> => { const all = new Float64Array(41 + 4 * gaps.length); all.set(p); all[40] = gaps.length; gaps.forEach((gap, i) => all.set(gap, 41 + 4 * i)); return all; };
let spreadOut: unknown = null;
export const spreadRowOf = (numbers: Float64Array, j: number, nr: number, scale: number, { shape, by }: Cells, law?: Float64Array): DiscRow => CORE.ask(c => {
  if (law) field(c, law);
  if (spreadOut !== numbers) { put(c, numbers); madeRecord(c.spread(), 'disc spread'); spreadOut = numbers; }
  madeRecord(c.spread_row(j, nr, scale, ...by), 'disc spread row');
  return rowTold(c, nr * shape[2] * 4, scale);
});
export function coarseNumbers(b: Pick<Birth, 'r0' | 'rmax'>, c: Cells, sums: readonly Float64Array[]): Float64Array<ArrayBuffer> {
  const ft = c.by[1], n = sums[0]!.length, nt = Math.floor(c.shape[1] / ft), all = new Float64Array(8 + nt * n); all.set([...c.shape, ...c.by, b.r0, Math.log(b.rmax / b.r0) / c.shape[0]]);
  for (let j = 0; j < nt * ft; j++) { const o = 8 + Math.floor(j / ft) * n, s = sums[j]!; for (let i = 0; i < n; i++) all[o + i]! += s[i]!; }
  return all;
}
const copy = (c: Core, numbers: Float64Array) => { if (copied !== numbers) { put(c, numbers); madeRecord(c.coarse(), 'disc coarse'); copied = numbers; } };
export const flyOf = (coarse: Float64Array, optics: readonly number[], packets: number, seed: number): Float64Array<ArrayBuffer> => CORE.ask(c => { copy(c, coarse); put(c, optics); madeRecord(c.fly(packets, seed), 'disc fly'); return new Float64Array(out(c)); });
export const finishOf = (coarse: Float64Array, flown: Float64Array, packets: number, second = false): Float32Array<ArrayBuffer> => CORE.ask(c => { copy(c, coarse); put(c, flown); madeRecord(c.finish(packets, +second), 'disc finish'); return new Float32Array(out(c)); });
export const THREADS = 4, SEED = 11;

let fielded: unknown = null;
const field = (c: Core, numbers: Float64Array) => { if (fielded !== numbers) { put(c, numbers); madeRecord(c.field(), 'disc field'); fielded = numbers; } };
export const fieldAt = (numbers: Float64Array, points: readonly number[]): Float64Array<ArrayBuffer> => CORE.ask(c => { field(c, numbers); put(c, points); madeRecord(c.field_at(), 'disc field at'); return new Float64Array(out(c)); });

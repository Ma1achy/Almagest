import { madeRecord } from '../../../core/loading/maker-request';
import { wasmCore } from '../../../core/loading/wasm';
import { recordOf, type Birth, type Cells, type Flow } from '../../../makers/cosmos/discs/planet-forming-disc';

interface Core {
  memory: WebAssembly.Memory; room(n: number): number; at(): number; size(): number;
  scene(): number; scene_row(j: number, nr: number, scale: number, fr: number, ft: number, ff: number): number; scene_map(which: number): number;
  coarse(): number; fly(packets: number, seed: number): number; finish(packets: number, second: number): number;
  field(): number; field_row(nr: number, nt: number, nf: number, ns: number, i: number): number; field_columns(n: number, m: number, nf: number, seg: number, j: number): number; field_cells(nr: number, nt: number, nf: number): number; field_light(packets: number): number;
  field_heat(n: number): number; field_warm(packets: number, seed: number): number; field_warmed(packets: number, least: number): number; field_soft(nr: number, nt: number): number; field_at(): number;
}
export const CORE = wasmCore<Core>('planet-disc', () => new URL('./planet-disc.wasm', import.meta.url), '88c25d300fad');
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
export function rowOf(numbers: Float64Array, j: number, nr: number, scale: number, by: Cells['by'], wide: number): { cells: Uint16Array<ArrayBuffer> | Float32Array<ArrayBuffer>; sums: Float64Array<ArrayBuffer> } {
  return CORE.ask(c => {
    scened(c, numbers); madeRecord(c.scene_row(j, nr, scale, ...by), 'disc scene row');
    const b = out(c), n = nr * wide * 4, cells = scale > 0 ? new Uint16Array(b, 0, n) : new Float32Array(b, 0, n), from = Math.ceil(cells.byteLength / 8) * 8;
    return { cells: cells.slice() as Uint16Array<ArrayBuffer> | Float32Array<ArrayBuffer>, sums: new Float64Array(b, from).slice() };
  });
}
export const mapOf = (numbers: Float64Array, which: 'gas' | 'sand'): { rows: number; map: Float32Array<ArrayBuffer> } => CORE.ask(c => { scened(c, numbers); const rows = madeRecord(c.scene_map(which === 'gas' ? 0 : 1), 'disc scene map'); return { rows, map: new Float32Array(out(c)) }; });
export function coarseNumbers(b: Birth, c: Cells, sums: readonly Float64Array[]): Float64Array<ArrayBuffer> {
  const ft = c.by[1], n = sums[0]!.length, nt = Math.floor(c.shape[1] / ft), all = new Float64Array(8 + nt * n); all.set([...c.shape, ...c.by, b.r0, Math.log(b.rmax / b.r0) / c.shape[0]]);
  for (let j = 0; j < nt * ft; j++) { const o = 8 + Math.floor(j / ft) * n, s = sums[j]!; for (let i = 0; i < n; i++) all[o + i]! += s[i]!; }
  return all;
}
const copy = (c: Core, numbers: Float64Array) => { if (copied !== numbers) { put(c, numbers); madeRecord(c.coarse(), 'disc coarse'); copied = numbers; celled = null; } };
export const flyOf = (coarse: Float64Array, optics: readonly number[], packets: number, seed: number): Float64Array<ArrayBuffer> => CORE.ask(c => { copy(c, coarse); put(c, optics); madeRecord(c.fly(packets, seed), 'disc fly'); return new Float64Array(out(c)); });
export const finishOf = (coarse: Float64Array, flown: Float64Array, packets: number, second = false): Float32Array<ArrayBuffer> => CORE.ask(c => { copy(c, coarse); put(c, flown); madeRecord(c.finish(packets, +second), 'disc finish'); return new Float32Array(out(c)); });
export const THREADS = 4, SEED = 11;

export type Room = readonly [number, number, number];
let fielded: unknown = null, celled: unknown = null, heated: unknown = null;
const field = (c: Core, numbers: Float64Array) => { if (fielded !== numbers) { put(c, numbers); madeRecord(c.field(), 'disc field'); fielded = numbers; } };
export const fieldAt = (numbers: Float64Array, points: readonly number[]): Float64Array<ArrayBuffer> => CORE.ask(c => { field(c, numbers); put(c, points); madeRecord(c.field_at(), 'disc field at'); return new Float64Array(out(c)); });
export const fieldRow = (numbers: Float64Array, [nr, nt, nf]: Room, ns: number, i: number): Float64Array<ArrayBuffer> => CORE.ask(c => { field(c, numbers); madeRecord(c.field_row(nr, nt, nf, ns, i), 'disc field row'); return new Float64Array(out(c)); });
export const fieldColumns = (numbers: Float64Array, n: number, m: number, nf: number, seg: number, j: number): Float32Array<ArrayBuffer> => CORE.ask(c => { field(c, numbers); madeRecord(c.field_columns(n, m, nf, seg, j), 'disc field columns'); return new Float32Array(out(c)); });
const cells = (c: Core, numbers: Float64Array, rho: Float64Array, room: Room) => { if (celled !== rho) { field(c, numbers); put(c, rho); madeRecord(c.field_cells(...room), 'disc field cells'); celled = rho; copied = null; } };
export const fieldFly = (numbers: Float64Array, rho: Float64Array, room: Room, optics: readonly number[], packets: number, seed: number): Float64Array<ArrayBuffer> => CORE.ask(c => { cells(c, numbers, rho, room); put(c, optics); madeRecord(c.fly(packets, seed), 'disc fly'); return new Float64Array(out(c)); });
export const fieldLight = (numbers: Float64Array, rho: Float64Array, room: Room, flown: Float64Array, packets: number): Float32Array<ArrayBuffer> => CORE.ask(c => { cells(c, numbers, rho, room); put(c, flown); madeRecord(c.field_light(packets), 'disc field light'); return new Float32Array(out(c)); });
const heat = (c: Core, numbers: Float64Array, rho: Float64Array, room: Room, star: Float64Array): Float64Array<ArrayBuffer> | null => { if (heated === rho) return null; celled = null; cells(c, numbers, rho, room); put(c, star); madeRecord(c.field_heat((star.length - 2) / 7), 'disc field heat'); celled = null; heated = rho; return new Float64Array(out(c)); };
export const fieldWarm = (numbers: Float64Array, rho: Float64Array, room: Room, star: Float64Array, t: Float64Array | null, packets: number, seed: number): Float64Array<ArrayBuffer> => CORE.ask(c => { if (!t) heated = null; const first = heat(c, numbers, rho, room, star); put(c, t ?? first!); madeRecord(c.field_warm(packets, seed), 'disc field warm'); return new Float64Array(out(c)); });
export const fieldWarmed = (numbers: Float64Array, rho: Float64Array, room: Room, star: Float64Array, flown: Float64Array, packets: number, least: number): Float64Array<ArrayBuffer> => CORE.ask(c => { heat(c, numbers, rho, room, star); put(c, flown); madeRecord(c.field_warmed(packets, least), 'disc field warmed'); return new Float64Array(out(c)); });
export const fieldSoft = (t: Float64Array, [nr, nt]: Room): Float32Array<ArrayBuffer> => CORE.ask(c => { put(c, t); madeRecord(c.field_soft(nr, nt), 'disc field soft'); return new Float32Array(out(c)); });

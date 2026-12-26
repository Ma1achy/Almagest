/**
 * Made things (stations, cities in space, craft, instruments and the places they stand in): the makers of cloud/space-builders, space-stations, spacecraft, instruments and
 * small finds, whole, in Rust (core/), run as wasm. This file only asks them. A scene is one line, as the makers' programs took it: maker, scene, key=value ...
 * Build: tools/made/build.sh.
 */
import { wasmCore } from '../../core/wasm';
import type { V3 } from '../../core/matter-types';

/** Words of a triangle: corners 9, normals 3, sheet 6, stuff. */
export const TRIANGLE = 19;
export type Line = string;
export interface Murk { scatter: V3; loss: V3; g: number; day: V3; fade: V3; up: V3; topM: number; reachM: number; sea: boolean }
export interface About { eye: V3; look: V3; up: V3; lensMm: number; openMm: number; sharpM: number; stars: number; dirtM: number; warmWm2: number; shapes: number; places: number; stuffs: number; suns: number; lamps: number; points: number; murk: Murk | null }
export interface Shape { low: V3; high: V3; triangles: number; most: number }
/** `axes`: where the shape's own x, y, z go; they carry its size. */
export interface Placed { axes: readonly [V3, V3, V3]; at: V3; shape: number; seed: bigint }
export interface Stuff { sent: readonly number[]; front: number; rough: number; sizeM: number; kelvin: number; glow: number; glowKelvin: number; worn: number; pattern: number; metal: boolean; listed: boolean; sided: boolean; craft: boolean; wear: readonly number[] }
export interface Sun { at: V3; radiusM: number; kelvin: number; share: number; mirrors: { middle: V3; axis: V3; lean: number; reachM: number; softRad: number; sectors: number; phase: number; beam: boolean; wideM: number } | null }
export interface Lamp { at: V3; radiusM: number; klm: number; kelvin: number; to: V3; cone: number }
export interface World { middle: V3; radiusM: number; turn: readonly number[]; kind: 'living' | 'bare' | 'ice'; seed: number; air: number; cloud: number; sea: number; towns: number; sent: readonly number[] }

interface Core {
  memory: WebAssembly.Memory; room(n: number): number; waves(): void; at(): number; size(): number; grown(): void;
  about(): void; shapes(): void; places(): void; stuff(): void; turns(): void; suns(): void; lamps(): void; points(): void; worlds(): void; fumes(): void;
  runs(each: number): void; run(i: number, from: number, to: number, cell: number): void; skin(i: number, from: number, nth: number, u: number, w: number, foot: number, low: number, high: number): void;
}
const core = wasmCore<Core>('made', () => new URL('./made.wasm', import.meta.url), '7d5e05953e84');
/** Version of the makers. Work kept between visits goes by it. */
export const MADE_MAKER = core.version;
/** Whether they can be asked now: in a worker always, on the page after the file has come. */
export const madeHere = (onHere?: () => void): boolean => core.here(onHere);
/** Until they can be asked. */
export const madeSoon = (): Promise<void> => core.soon();
/** A scene that cannot be had: not one of the makers', or more than the core has room for. */
export class NoScene extends Error { constructor(line: Line, cause: unknown) { super(`The scene '${line}' cannot be made: unknown to the makers, or too large for the browser`, { cause }); } }
/** Every question names its scene; the core keeps the last one grown. */
const asked = (line: Line, f: (c: Core) => void): ArrayBuffer => { try { return answer(line, f); } catch (e) { throw e instanceof WebAssembly.RuntimeError || e instanceof RangeError ? new NoScene(line, e) : e; } };
const answer = (line: Line, f: (c: Core) => void): ArrayBuffer => core.ask(c => {
  const text = new TextEncoder().encode(line), at = c.room(text.length); new Uint8Array(c.memory.buffer, at, text.length).set(text); c.grown();
  f(c);
  const from = c.at() >>> 0; return c.memory.buffer.slice(from, from + 4 * c.size());
});
const wide = (line: Line, f: (c: Core) => void) => new Float64Array(asked(line, f));
/** Reads one after the other. */
function reader(v: Float64Array, from = 0) { let o = from; const n = () => v[o++]!; return { n, v3: (): V3 => [n(), n(), n()], some: (k: number) => Array.from({ length: k }, n) }; }
const list = <T>(v: Float64Array, words: number, one: (r: ReturnType<typeof reader>) => T): T[] => Array.from({ length: v.length / words }, (_, i) => one(reader(v, i * words)));

export function aboutScene(line: Line): About {
  const r = reader(wide(line, c => c.about()));
  const o = { eye: r.v3(), look: r.v3(), up: r.v3(), lensMm: r.n(), openMm: r.n(), sharpM: r.n(), stars: r.n(), dirtM: r.n(), warmWm2: r.n(), shapes: r.n(), places: r.n(), stuffs: r.n(), suns: r.n(), lamps: r.n(), points: r.n() };
  return { ...o, murk: r.n() ? { scatter: r.v3(), loss: r.v3(), g: r.n(), day: r.v3(), fade: r.v3(), up: r.v3(), topM: r.n(), reachM: r.n(), sea: r.n() > 0 } : null };
}
export const shapesOf = (line: Line): Shape[] => list(wide(line, c => c.shapes()), 8, r => ({ low: r.v3(), high: r.v3(), triangles: r.n(), most: r.n() }));
export function placesOf(line: Line): Placed[] {
  const b = asked(line, c => c.places()), v = new Float64Array(b), w = new Uint32Array(b);
  return Array.from({ length: v.length / 14 }, (_, i) => { const r = reader(v, 14 * i), o = 28 * i + 24; return { axes: [r.v3(), r.v3(), r.v3()], at: r.v3(), shape: w[o]!, seed: BigInt(w[o + 1]!) | BigInt(w[o + 2]!) << 32n }; });
}
/** A part that turns after the sun: the shape's place in `placesOf`, a point of its axis, the axis, and what looks at the sun as it was built. */
export interface Turning { place: number; at: V3; axis: V3; /** What looked at the sun as it was built. */ rest: V3; /** Turns a second by the clock instead; 0: it follows the sun. */ perS: number }
export const turnsOf = (line: Line): Turning[] => list(wide(line, c => c.turns()), 11, r => ({ place: r.n(), at: r.v3(), axis: r.v3(), rest: r.v3(), perS: r.n() }));
export const stuffOf = (line: Line): Stuff[] => list(wide(line, c => c.stuff()), 34, r => ({ sent: r.some(8), front: r.n(), rough: r.n(), sizeM: r.n(), kelvin: r.n(), glow: r.n(), glowKelvin: r.n(), worn: r.n(), pattern: r.n(), metal: r.n() > 0, listed: r.n() > 0, sided: r.n() > 0, craft: r.n() > 0, wear: r.some(13) }));
export const sunsOf = (line: Line): Sun[] => list(wide(line, c => c.suns()), 20, r => { const o = { at: r.v3(), radiusM: r.n(), kelvin: r.n(), share: r.n() }, by = r.n() > 0, m = { middle: r.v3(), axis: r.v3(), lean: r.n(), reachM: r.n(), softRad: r.n(), sectors: r.n(), phase: r.n(), beam: r.n() > 0, wideM: r.n() }; return { ...o, mirrors: by ? m : null }; });
export const lampsOf = (line: Line): Lamp[] => list(wide(line, c => c.lamps()), 10, r => ({ at: r.v3(), radiusM: r.n(), klm: r.n(), kelvin: r.n(), to: r.v3(), cone: r.n() }));
export const pointsOf = (line: Line): { at: V3; sent: V3 }[] => list(wide(line, c => c.points()), 6, r => ({ at: r.v3(), sent: r.v3() }));
export const worldsOf = (line: Line): World[] => list(wide(line, c => c.worlds()), 27, r => ({ middle: r.v3(), radiusM: r.n(), turn: r.some(9), kind: (['living', 'bare', 'ice'] as const)[r.n()]!, seed: r.n(), air: r.n(), cloud: r.n(), sea: r.n(), towns: r.n(), sent: r.some(8) }));
/** Fire and smoke, each in the makers' words (makers/made/core/src/fume.rs): its sort, then its numbers. */
export function fumesOf(line: Line): Uint32Array<ArrayBuffer>[] { const w = new Uint32Array(asked(line, c => c.fumes())), out: Uint32Array<ArrayBuffer>[] = []; for (let o = 0; o < w.length; o += 1 + w[o]!) out.push(w.slice(o + 1, o + 1 + w[o]!)); return out; }
/** A run of a shape's triangles that lie together, and the stuffs it is of: a triangle's stuff is a place in that list. `most`: the one with most of its outside. */
export interface Run { shape: number; from: number; to: number; low: V3; high: V3; most: number; stuffs: readonly number[] }
export const runsOf = (line: Line, each: number): Run[] => list(wide(line, c => c.runs(each)), 36, r => { const o = { shape: r.n(), from: r.n(), to: r.n(), low: r.v3(), high: r.v3(), most: r.n() }, n = r.n(); return { ...o, stuffs: r.some(24).slice(0, n) }; });
/** Its triangles, without panes. `cellM` > 0: as from where that length is under a pixel. */
export const trianglesOf = (line: Line, r: { shape: number; from: number; to: number }, cellM: number): Uint32Array<ArrayBuffer> => new Uint32Array(asked(line, c => c.run(r.shape, r.from, r.to, cellM)));
/** The makers' own skin at a point of the so-manieth triangle of a run: for tests. */
export function skinOf(line: Line, run: Run, nth: number, u: number, w: number, foot: number, seed: bigint) {
  const r = reader(wide(line, c => c.skin(run.shape, run.from, nth, u, w, foot, Number(seed & 0xffffffffn), Number(seed >> 32n))));
  return { sent: r.v3(), front: r.v3(), metal: r.n(), rough: r.n(), n: r.v3(), glow: r.v3(), kelvin: r.n(), through: r.n(), dust: r.n(), clear: r.n() };
}
/** The waves of a sea as the old program for boats listed them: wind, fetch, hours, depth, direction, seed, then swells (src/makers/made/core/src/sea). */
export const wavesOf = (numbers: readonly number[]): string => core.ask(c => {
  const text = new TextEncoder().encode(numbers.join(' ')), at = c.room(text.length); new Uint8Array(c.memory.buffer, at, text.length).set(text); c.waves();
  const from = c.at() >>> 0; return Array.from(new Uint32Array(c.memory.buffer.slice(from, from + 4 * c.size())), x => String.fromCharCode(x)).join('');
});

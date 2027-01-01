import { attempt, failed, succeeded, type Result } from '../../../core/result';
// source: cloud/space-builders, space-stations, spacecraft, instruments
import { madeRecord, makerRequest } from '../../../core/loading/maker-request';
import { wasmCore } from '../../../core/loading/wasm';
import type { Vector3 } from '../../../core/physics/matter/types';
import { keptAnswer, keptForm, keptLine, type Answer } from './kept/file';
import { TRIANGLE } from './kept/pack';

export { TRIANGLE };
export type Line = string;
export interface Murk {
  scatter: Vector3; loss: Vector3; g: number; day: Vector3; fade: Vector3; up: Vector3;
  topM: number; reachM: number; sea: boolean;
}
export interface About {
  eye: Vector3; look: Vector3; up: Vector3; lensMm: number; openMm: number; sharpM: number;
  stars: number; dirtM: number; warmWm2: number; shapes: number; places: number; stuffs: number;
  suns: number; lamps: number; points: number; murk: Murk | null;
}
export interface Shape { low: Vector3; high: Vector3; triangles: number; most: number }
export interface Placed { axes: readonly [Vector3, Vector3, Vector3]; at: Vector3; shape: number; seed: bigint }
export interface Stuff {
  sent: readonly number[]; front: number; rough: number; sizeM: number; kelvin: number;
  glow: number; glowKelvin: number; worn: number; pattern: number;
  metal: boolean; listed: boolean; sided: boolean; craft: boolean; wear: readonly number[];
}
export interface Sun {
  at: Vector3; radiusM: number; kelvin: number; share: number;
  mirrors: {
    middle: Vector3; axis: Vector3; lean: number; reachM: number;
    softRad: number; sectors: number; phase: number; beam: boolean; wideM: number;
  } | null;
}
export interface Lamp { at: Vector3; radiusM: number; klm: number; kelvin: number; to: Vector3; cone: number }
export interface World {
  middle: Vector3; radiusM: number; turn: readonly number[]; kind: 'living' | 'bare' | 'ice';
  seed: number; air: number; cloud: number; sea: number; towns: number; sent: readonly number[];
}
export interface RingWorld {
  middle: Vector3; axis: Vector3; radiusM: number; wideM: number; wallM: number; clearAt: Vector3; clearM: number;
  seed: number; air: number; cloud: number; sea: number; towns: number;
}

interface Core {
  memory: WebAssembly.Memory; room(n: number): number; waves(): number; legs(until: number): number; burners(): number; puffs(): number; births(t: number, from: number, to: number): number; at(): number; size(): number; grown(): number; grows(points: number): number;
  about(): number; shapes(): number; places(): number; stuff(): number; turns(): number;
  suns(): number; lamps(): number; points(): number; worlds(): number; fumes(): number; rings(): number;
  runs(each: number): number; run(i: number, from: number, to: number, cell: number): number;
  skin(i: number, from: number, nth: number, u: number, w: number, foot: number, low: number, high: number): number;
}
const core = wasmCore<Core>('made', () => new URL('./made.wasm', import.meta.url), '1989854fcc43');
export const MADE_MAKER = core.version;
export const madeHere = (onHere?: () => void): boolean => core.here(onHere);
export const madeSoon = () => core.soon();
export interface SceneFault { kind: 'scene'; line: Line; cause: unknown }
export function readScene<T>(line: Line, read: () => T): Result<T, SceneFault> {
  return attempt(read, cause => ({ kind: 'scene', line, cause }));
}
function name(c: Core, line: Line): Core {
  const text = new TextEncoder().encode(line), at = c.room(text.length);
  new Uint8Array(c.memory.buffer, at, text.length).set(text);
  return c;
}
const grow = (c: Core, line: Line): number => name(c, line).grown();
// source: made-moon has 1.1 million heights at some 2 us each beside a loaded machine; its last piece, which lays out the triangles, takes 0.8 s, and what stands before the ground is made again for each piece
const HEIGHTS_BEFORE_REST = 300_000, GROWS_ON = 1;
export function* opening(line: Line): Generator<undefined, void> {
  while (core.ask(c => name(c, line).grows(HEIGHTS_BEFORE_REST)) === GROWS_ON) yield;
}
function output(c: Core, line: Line, f: (c: Core) => number): ArrayBuffer {
  madeRecord(f(c), line);
  const from = c.at() >>> 0; return c.memory.buffer.slice(from, from + 4 * c.size());
}
const asked = (line: Line, f: (c: Core) => number): ArrayBuffer => core.ask(c => {
  madeRecord(grow(c, line), line);
  return output(c, line, f);
});
const kept = (line: Line, answer: Answer, f: (c: Core) => number): ArrayBuffer => keptAnswer(MADE_MAKER, line, answer) ?? asked(line, f);
export const standsKept = (line: Line): boolean => !!keptLine(MADE_MAKER, line);
export const burns = (line: Line): boolean => keptLine(MADE_MAKER, line)?.fires ?? true;
export const firstForm = (line: Line, run: { shape: number; from: number }) => keptForm(MADE_MAKER, line, run);
const wide = (line: Line, f: (c: Core) => number) => new Float64Array(asked(line, f));
function reader(v: Float64Array, from = 0) { let o = from; const n = () => v[o++]!; return { n, v3: (): Vector3 => [n(), n(), n()], some: (k: number) => Array.from({ length: k }, n) }; }
const list = <T>(v: Float64Array, words: number, one: (r: ReturnType<typeof reader>) => T): T[] => Array.from({ length: v.length / words }, (_, i) => one(reader(v, i * words)));

export function openScene(line: Line): Result<About, SceneFault> {
  const first = keptAnswer(MADE_MAKER, line, 'about');
  if (first) return succeeded(about(new Float64Array(first)));
  const opened = readScene(line, () => core.ask((c): Result<About, SceneFault> => {
    const request = makerRequest(grow(c, line), line);
    if (!request.ok) return failed({ kind: 'scene', line, cause: request.error.kind });
    return succeeded(about(new Float64Array(output(c, line, c => c.about()))));
  }));
  return opened.ok ? opened.value : opened;
}
export const aboutScene = (line: Line): About => about(new Float64Array(kept(line, 'about', c => c.about())));
function about(words: Float64Array): About {
  const r = reader(words);
  const o = {
    eye: r.v3(), look: r.v3(), up: r.v3(), lensMm: r.n(), openMm: r.n(), sharpM: r.n(),
    stars: r.n(), dirtM: r.n(), warmWm2: r.n(), shapes: r.n(), places: r.n(),
    stuffs: r.n(), suns: r.n(), lamps: r.n(), points: r.n(),
  };
  return {
    ...o,
    murk: r.n()
      ? {
          scatter: r.v3(), loss: r.v3(), g: r.n(), day: r.v3(), fade: r.v3(),
          up: r.v3(), topM: r.n(), reachM: r.n(), sea: r.n() > 0,
        }
      : null,
  };
}
export const shapesOf = (line: Line): Shape[] =>
  list(wide(line, c => c.shapes()), 8, r => ({ low: r.v3(), high: r.v3(), triangles: r.n(), most: r.n() }));
export function placesOf(line: Line): Placed[] {
  const b = kept(line, 'places', c => c.places()), v = new Float64Array(b), w = new Uint32Array(b);
  return Array.from({ length: v.length / 14 }, (_, i) => {
    const r = reader(v, 14 * i), o = 28 * i + 24;
    return {
      axes: [r.v3(), r.v3(), r.v3()], at: r.v3(), shape: w[o]!,
      seed: BigInt(w[o + 1]!) | BigInt(w[o + 2]!) << 32n,
    };
  });
}
export interface Turning { place: number; at: Vector3; axis: Vector3; rest: Vector3; perS: number }
export const turnsOf = (line: Line): Turning[] =>
  list(new Float64Array(kept(line, 'turns', c => c.turns())), 11, r => ({ place: r.n(), at: r.v3(), axis: r.v3(), rest: r.v3(), perS: r.n() }));
export const stuffOf = (line: Line): Stuff[] =>
  list(new Float64Array(kept(line, 'stuff', c => c.stuff())), 34, r => ({
    sent: r.some(8), front: r.n(), rough: r.n(), sizeM: r.n(), kelvin: r.n(),
    glow: r.n(), glowKelvin: r.n(), worn: r.n(), pattern: r.n(),
    metal: r.n() > 0, listed: r.n() > 0, sided: r.n() > 0, craft: r.n() > 0, wear: r.some(13),
  }));
export const sunsOf = (line: Line): Sun[] =>
  list(wide(line, c => c.suns()), 20, r => {
    const o = { at: r.v3(), radiusM: r.n(), kelvin: r.n(), share: r.n() }, by = r.n() > 0;
    const m = {
      middle: r.v3(), axis: r.v3(), lean: r.n(), reachM: r.n(), softRad: r.n(),
      sectors: r.n(), phase: r.n(), beam: r.n() > 0, wideM: r.n(),
    };
    return { ...o, mirrors: by ? m : null };
  });
export const lampsOf = (line: Line): Lamp[] =>
  list(new Float64Array(kept(line, 'lamps', c => c.lamps())), 10, r => ({
    at: r.v3(), radiusM: r.n(), klm: r.n(), kelvin: r.n(), to: r.v3(), cone: r.n(),
  }));
export const pointsOf = (line: Line): { at: Vector3; sent: Vector3 }[] =>
  list(wide(line, c => c.points()), 6, r => ({ at: r.v3(), sent: r.v3() }));
export const worldsOf = (line: Line): World[] =>
  list(wide(line, c => c.worlds()), 27, r => ({
    middle: r.v3(), radiusM: r.n(), turn: r.some(9), kind: (['living', 'bare', 'ice'] as const)[r.n()]!,
    seed: r.n(), air: r.n(), cloud: r.n(), sea: r.n(), towns: r.n(), sent: r.some(8),
  }));
export const ringsOf = (line: Line): RingWorld[] =>
  list(wide(line, c => c.rings()), 18, r => ({
    middle: r.v3(), axis: r.v3(), radiusM: r.n(), wideM: r.n(), wallM: r.n(), clearAt: r.v3(), clearM: r.n(),
    seed: r.n(), air: r.n(), cloud: r.n(), sea: r.n(), towns: r.n(),
  }));
export function fumesOf(line: Line): Uint32Array<ArrayBuffer>[] {
  if (!burns(line)) return [];
  const w = new Uint32Array(asked(line, c => c.fumes())), out: Uint32Array<ArrayBuffer>[] = [];
  for (let o = 0; o < w.length; o += 1 + w[o]!) out.push(w.slice(o + 1, o + 1 + w[o]!));
  return out;
}
export const EACH = 12000;
export interface Run { shape: number; from: number; to: number; low: Vector3; high: Vector3; most: number; stuffs: readonly number[]; foldM: number }
export const runsOf = (line: Line, each: number): Run[] =>
  list(each === EACH ? new Float64Array(kept(line, 'runs', c => c.runs(each))) : wide(line, c => c.runs(each)), 36, r => {
    const o = { shape: r.n(), from: r.n(), to: r.n(), low: r.v3(), high: r.v3(), most: r.n() }, n = r.n();
    return { ...o, stuffs: r.some(24).slice(0, n), foldM: r.n() };
  });
export const trianglesOf = (line: Line, r: { shape: number; from: number; to: number }, cellM: number): Uint32Array<ArrayBuffer> =>
  new Uint32Array(asked(line, c => c.run(r.shape, r.from, r.to, cellM)));
// source: OURS, a run of nothing but parts too small for this cell is one empty triangle, not its finest cut
export const foldedAway = (line: Line, r: { shape: number; from: number; to: number }, cellM: number) => !trianglesOf(line, r, -cellM).length;
export function skinOf(line: Line, run: Run, nth: number, u: number, w: number, foot: number, seed: bigint) {
  const r = reader(wide(line, c => c.skin(run.shape, run.from, nth, u, w, foot, Number(seed & 0xffffffffn), Number(seed >> 32n))));
  return {
    sent: r.v3(), front: r.v3(), metal: r.n(), rough: r.n(), n: r.v3(),
    glow: r.v3(), kelvin: r.n(), through: r.n(), dust: r.n(), clear: r.n(),
  };
}
export interface Knot { t: number; at: Vector3; go: Vector3; turned: readonly [number, number, number, number] }
export interface Leg { bodies: number; down: boolean; knots: Knot[] }
export interface Legs { radiusM: number; gravityM3S2: number; turnMS: number; legs: Leg[] }
export const legsOf = (id: string, untilS: number): Legs => core.ask(c => {
  const v = new Float64Array(output(name(c, id), id, c => c.legs(untilS))), r = reader(v), head = { radiusM: r.n(), gravityM3S2: r.n(), turnMS: r.n() }, legs: Leg[] = [];
  for (let o = 3; o < v.length;) {
    const bodies = r.n(), down = r.n() > 0, count = r.n();
    legs.push({ bodies, down, knots: Array.from({ length: count }, () => ({ t: r.n(), at: r.v3(), go: r.v3(), turned: [r.n(), r.n(), r.n(), r.n()] })) });
    o += 3 + 11 * count;
  }
  return { ...head, legs };
});
export const puffsOf = (line: Line): Float64Array => wide(line, c => c.puffs());
export const birthsOf = (id: string, timeS: number, fromS: number, toS: number): Float64Array => core.ask(c => new Float64Array(output(name(c, id), id, c => c.births(timeS, fromS, toS))));
export const burnersOf = (id: string): Float64Array => core.ask(c => new Float64Array(output(name(c, id), id, c => c.burners())));
// source: src/makers/built/made/rust/src/sea
export const wavesOf = (numbers: readonly number[]): string => core.ask(c => {
  madeRecord(name(c, numbers.join(' ')).waves(), 'sea waves');
  const from = c.at() >>> 0;
  return Array.from(new Uint32Array(c.memory.buffer.slice(from, from + 4 * c.size())), x => String.fromCharCode(x)).join('');
});
export function answersOf(line: Line): { answers: Record<Answer, ArrayBuffer>; fires: boolean } {
  const say = (f: (c: Core) => number) => asked(line, f);
  return { fires: say(c => c.fumes()).byteLength > 0, answers: { about: say(c => c.about()), places: say(c => c.places()), turns: say(c => c.turns()), stuff: say(c => c.stuff()), runs: say(c => c.runs(EACH)), lamps: say(c => c.lamps()) } };
}

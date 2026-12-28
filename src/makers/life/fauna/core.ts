import { madeRecord } from '../../../core/loading/maker-request';
import { wasmCore } from '../../../core/loading/wasm';

type UnitShare = number;
type MetresPerS2 = number;
type Seconds = number;
export interface Who {
  kind: number;
  seed: number;
  male: UnitShare;
  age: UnitShare;
  cond: number;
  winter: UnitShare;
  rut: UnitShare;
}
export interface Fine { fine: number; splits: number; tufts: number }
export interface Form {   words: Uint32Array; index: Uint32Array;   hair: Uint32Array }
export interface Clip {   words: Uint32Array; frames: number; bones: number;   reachM: number }
interface Core { memory: WebAssembly.Memory; at(i: number): number; size(i: number): number; form(...a: number[]): number; clip(...a: number[]): number }

const core = wasmCore<Core>('fauna', () => new URL('./core.wasm', import.meta.url), 'd6f3175a8529');
const asked = <T>(f: (c: Core, list: (i: number) => Uint32Array) => T): T => core.ask(c => f(c, i => new Uint32Array(c.memory.buffer, c.at(i), c.size(i)).slice()));
const who = (w: Who) => [w.kind, w.seed, w.male, w.age, w.cond, w.winter, w.rut] as const;
const kept = new Map<string, unknown>(), KEEP = 3;
function once<T>(key: string, make: () => T): T {
  const had = kept.get(key) as T | undefined, made = had ?? make();
  kept.delete(key); kept.set(key, made); if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
  return made;
}
export const form = (w: Who, f: Fine): Form => once(JSON.stringify(['form', w, f]), () => asked((c, list) => { madeRecord(c.form(...who(w), f.fine, f.splits, f.tufts), `animal kind ${w.kind}`); return { words: list(0), index: list(1), hair: list(2) }; }));
export const clip = (w: Who, gravityMS2: MetresPerS2, day: number, hz: number): Clip =>
  once(JSON.stringify(['clip', w, gravityMS2, day, hz]), () => asked((c, list) => {
    madeRecord(c.clip(...who(w), gravityMS2, day, hz), `animal kind ${w.kind}`);
    const n = list(1);
    return { words: list(0), frames: n[0]!, bones: n[1]!, reachM: new Float32Array(n.buffer)[2]! };
  }));
export const BUILDER = core.version.slice(0, 8) + '-5f8e35e2';
// source: SECONDS in makers/life/fauna/rust/src/clip.rs
export const CLIP_S: Seconds = 52;

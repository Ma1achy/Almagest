import { madeRecord } from '../../core/maker-request';
import { wasmCore } from '../../core/wasm';

/** Who an animal is. `age` 0 newborn to 1 grown, `cond` -1 starved to 1 fat, `winter` its coat, `rut` the stag's season; all but `cond` 0 to 1. */
export interface Who { kind: number; seed: number; male: number; age: number; cond: number; winter: number; rut: number }
export interface Fine { fine: number; splits: number; tufts: number }
export interface Form {   words: Uint32Array; index: Uint32Array;   hair: Uint32Array }
export interface Clip {   words: Uint32Array; frames: number; bones: number;   reachM: number }
interface Core { memory: WebAssembly.Memory; at(i: number): number; size(i: number): number; form(...a: number[]): number; clip(...a: number[]): number }

const core = wasmCore<Core>('fauna', () => new URL('./core.wasm', import.meta.url), '09953bd9c8d9');
const asked = <T>(f: (c: Core, list: (i: number) => Uint32Array) => T): T => core.ask(c => f(c, i => new Uint32Array(c.memory.buffer, c.at(i), c.size(i)).slice()));
const who = (w: Who) => [w.kind, w.seed, w.male, w.age, w.cond, w.winter, w.rut] as const;
const kept = new Map<string, unknown>(), KEEP = 3;
function once<T>(key: string, make: () => T): T {
  const had = kept.get(key) as T | undefined, made = had ?? make();
  kept.delete(key); kept.set(key, made); if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
  return made;
}
export const form = (w: Who, f: Fine): Form => once(JSON.stringify(['form', w, f]), () => asked((c, list) => { madeRecord(c.form(...who(w), f.fine, f.splits, f.tufts), `animal kind ${w.kind}`); return { words: list(0), index: list(1), hair: list(2) }; }));
/** A round of feeding, walking and looking about under this pull, m/s2. `day`: another number, another round. */
export const clip = (w: Who, gravity: number, day: number, hz: number): Clip => once(JSON.stringify(['clip', w, gravity, day, hz]), () => asked((c, list) => {
  madeRecord(c.clip(...who(w), gravity, day, hz), `animal kind ${w.kind}`); const n = list(1); return { words: list(0), frames: n[0]!, bones: n[1]!, reachM: new Float32Array(n.buffer)[2]! };
}));
export const BUILDER = core.version.slice(0, 8) + '-fa702942';
/** Seconds of a clip. Twin: SECONDS in makers/fauna/core/src/clip.rs. */
export const CLIP_S = 52;

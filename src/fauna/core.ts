/**
 * The body builder and its movement: Rust (core/), run as wasm in the worker that runs the jobs. A form is grown once and its parts handed out: skin, tufts, clip.
 * Build: see core/Cargo.toml, then copy fauna.wasm here.
 */
/** Who an animal is. `age` 0 newborn to 1 grown, `cond` -1 starved to 1 fat, `winter` its coat, `rut` the stag's season; all but `cond` 0 to 1. */
export interface Who { kind: number; seed: number; male: number; age: number; cond: number; winter: number; rut: number }
/** How finely it is grown: triangles so many times as wide as they can be, each then split so many times. Tufts of hair in the whole coat. */
export interface Fine { fine: number; splits: number; tufts: number }
export interface Form { /** Eight words a corner (core/src/form.rs). */ words: Uint32Array; index: Uint32Array; /** Three corners a tuft. */ hair: Uint32Array }
export interface Clip { /** Five words a bone, frame by frame (core/src/clip.rs). */ words: Uint32Array; frames: number; bones: number; /** Farthest it goes from the middle of its round, m. */ reachM: number }
interface Core { memory: WebAssembly.Memory; at(i: number): number; size(i: number): number; form(...a: number[]): void; clip(...a: number[]): void }

let core: Core | undefined;
/** Jobs run at once and may not wait: a worker may ask for a file and stand still until it is there. Outside a browser it is read from the disk. */
function bytes(): ArrayBuffer {
  const url = new URL('./fauna.wasm', import.meta.url);
  if (typeof XMLHttpRequest === 'undefined') {
    const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): { readFileSync(u: URL): Uint8Array } } }).process.getBuiltinModule('fs'), b = fs.readFileSync(url);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  }
  const ask = new XMLHttpRequest(); ask.open('GET', url, false); ask.responseType = 'arraybuffer'; ask.send();
  if (ask.status !== 200) throw new Error(`The body builder did not come: ${ask.status}`);
  return ask.response as ArrayBuffer;
}
/** Asks the builder. If it breaks on a record its memory is not to be trusted: the next question starts a new one. */
function asked<T>(f: (c: Core, list: (i: number) => Uint32Array) => T): T {
  core ??= new WebAssembly.Instance(new WebAssembly.Module(bytes()), {}).exports as unknown as Core;
  const c = core; core = undefined;
  const made = f(c, i => new Uint32Array(c.memory.buffer, c.at(i), c.size(i)).slice());
  core = c; return made;
}
const who = (w: Who) => [w.kind, w.seed, w.male, w.age, w.cond, w.winter, w.rut] as const;
/** The last few answers: the skin and the coat of one level come from one growing. */
const kept = new Map<string, unknown>(), KEEP = 3;
function once<T>(key: string, make: () => T): T {
  const had = kept.get(key) as T | undefined, made = had ?? make();
  kept.delete(key); kept.set(key, made); if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
  return made;
}
export const form = (w: Who, f: Fine): Form => once(JSON.stringify(['form', w, f]), () => asked((c, list) => { c.form(...who(w), f.fine, f.splits, f.tufts); return { words: list(0), index: list(1), hair: list(2) }; }));
/** A round of feeding, walking and looking about under this pull, m/s2. `day`: another number, another round. */
export const clip = (w: Who, gravity: number, day: number, hz: number): Clip => once(JSON.stringify(['clip', w, gravity, day, hz]), () => asked((c, list) => {
  c.clip(...who(w), gravity, day, hz); const n = list(1); return { words: list(0), frames: n[0]!, bones: n[1]!, reachM: new Float32Array(n.buffer)[2]! };
}));
/** Version of what grows a form: hashes of fauna.wasm, which holds the records, and of mesh.ts, fur.ts, round.ts and the engine's law of hair. A test fails when they change and this does not. */
export const BUILDER = 'c250eb89-746c9588';
/** Seconds of a clip. Twin: SECONDS in core/src/clip.rs. */
export const CLIP_S = 52;

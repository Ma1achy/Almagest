/** Old makers written in Rust take doubles and answer in floats. How such a core starts: engine/wasm.ts; it is asked in a worker, for these makers take seconds. */
import type { Exports } from '../engine/wasm';
export interface Maker extends Exports { at(): number; size(): number; room(n: number): number }
/** Doubles for the next question, and what was answered to the last. */
export const giveMaker = (c: Maker, x: ArrayLike<number>): void => { const at = c.room(x.length); new Float64Array(c.memory.buffer, at, x.length).set(x); };
export const madeBy = (c: Maker): Float32Array<ArrayBuffer> => new Float32Array(c.memory.buffer.slice(c.at(), c.at() + 4 * c.size()));

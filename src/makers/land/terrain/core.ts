import type { Exports } from '../../../core/loading/wasm';
export interface Maker extends Exports { at(): number; size(): number; room(n: number): number }
export const giveMaker = (c: Maker, x: ArrayLike<number>): void => { const at = c.room(x.length); new Float64Array(c.memory.buffer, at, x.length).set(x); };
export const madeBy = (c: Maker): Float32Array<ArrayBuffer> => new Float32Array(c.memory.buffer.slice(c.at(), c.at() + 4 * c.size()));

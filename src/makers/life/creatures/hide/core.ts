import { wasmCore } from '../../../../core/loading/wasm';

interface Core { memory: WebAssembly.Memory; room(n: number): number; skin(): number; at(): number }
// source: OURS, the skin of cloud/aliens-2 in two sizes of cell and drawn taut, for bodies that are grown; the designs of that branch keep its own (fauna/flesh), for their shapes are finished
const core = wasmCore<Core>('hide', () => new URL('./hide.wasm', import.meta.url), '57a092ceaf2c');
export const hideOf = (job: ArrayLike<number>): ArrayBuffer => core.ask(c => {
  const to = c.room(job.length); new Float32Array(c.memory.buffer, to, job.length).set(job);
  const n = c.skin(), at = c.at(); return c.memory.buffer.slice(at, at + 4 * n);
});

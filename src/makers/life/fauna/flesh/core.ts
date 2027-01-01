// source: cloud/aliens-2 (core/src/skin.rs)
import { wasmCore } from '../../../../core/loading/wasm';

interface Core { memory: WebAssembly.Memory; room(n: number): number; skin(): number; at(): number }
const core = wasmCore<Core>('flesh', () => new URL('./core.wasm', import.meta.url), '57a092ceaf2c');
export const FLESH = core.version;
export const skinOf = (job: ArrayLike<number>): ArrayBuffer => core.ask(c => {
  const to = c.room(job.length); new Float32Array(c.memory.buffer, to, job.length).set(job);
  const n = c.skin(), at = c.at(); return c.memory.buffer.slice(at, at + 4 * n);
});

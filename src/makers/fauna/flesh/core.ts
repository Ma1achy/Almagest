/** One skin over many strands: the maker of cloud/aliens-2, whole, in Rust (core/), run as wasm. Numbers in and out as core/src/skin.rs lists them. */
import { wasmCore } from '../../../core/wasm';

interface Core { memory: WebAssembly.Memory; room(n: number): number; skin(): number; at(): number }
const core = wasmCore<Core>('flesh', () => new URL('./flesh.wasm', import.meta.url), '7218ea14d5b6');
export const FLESH = core.version;
export const skinOf = (job: ArrayLike<number>): ArrayBuffer => core.ask(c => {
  const to = c.room(job.length); new Float32Array(c.memory.buffer, to, job.length).set(job);
  const n = c.skin(), at = c.at(); return c.memory.buffer.slice(at, at + 4 * n);
});

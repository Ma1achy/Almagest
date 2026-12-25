/** One skin over many strands: the maker of cloud/aliens-2, whole, in Rust (core/), run as wasm. Numbers in and out as core/src/skin.rs lists them. */
import { coreBytes } from '../wasm';

interface Core { memory: WebAssembly.Memory; room(n: number): number; skin(): number; at(): number }
let core: Core | undefined;
/** If it breaks its memory is not to be trusted: the next question starts a new one. */
export function skinOf(job: ArrayLike<number>): ArrayBuffer {
  const c = core ?? new WebAssembly.Instance(new WebAssembly.Module(coreBytes(new URL('./flesh.wasm', import.meta.url))), {}).exports as unknown as Core; core = undefined;
  const to = c.room(job.length); new Float32Array(c.memory.buffer, to, job.length).set(job);
  const n = c.skin(), at = c.at(), made = c.memory.buffer.slice(at, at + 4 * n); core = c;
  return made as ArrayBuffer;
}

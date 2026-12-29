/** Broken cloud over a place: a grid of its drops, made by the old maker (heaps/src/cloud.rs, of cloud/cinematic-light), in the words that body/heaps.wgsl reads. Seconds of work: asked in a worker. */
import { wasmCore } from '../engine/wasm';
import type { Heaps } from '../ground/pictures/index';

interface Core { memory: WebAssembly.Memory; at(): number; size(): number; room(n: number): number; make(): void }
const CORE = wasmCore<Core>('heaps', () => new URL('./heaps.wasm', import.meta.url), '7bdef493baf3');
/** Words before the grid (heaps/src/door.rs). */
export const HEAPS_WORDS = 32;
/** `sun`: the way to it on the place's axes, up last. */
export function makeHeaps(h: Heaps, sun: readonly number[]): Uint32Array<ArrayBuffer> {
  const m = h.moment, km = (v: readonly number[]) => v.map(x => 1e3 * x);
  return CORE.ask(c => {
    const at = c.room(22); new Float32Array(c.memory.buffer, at, 22).set([h.cover, 1e3 * h.baseKm, 1e3 * h.deepKm, h.loss, 1e3 * h.wideKm, h.seed, 0, 0, h.flat, h.rain, ...sun, m ? 1 : 0, ...(m ? [...km(m.sunny), ...km(m.shaded)] : Array<number>(8).fill(0))]);
    c.make(); const from = c.at(); return new Uint32Array(c.memory.buffer.slice(from, from + 4 * c.size()));
  });
}

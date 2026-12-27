// source: cloud/ocean-2
import { wasmCore } from '../../core/wasm';

export interface Core {
  memory: WebAssembly.Memory; at(): number; size(): number;
  room(n: number): number; glint(el: number, az: number): void;
  sea(gravity: number, wind: number, way: number, fetchM: number, hours: number, depthM: number, seed: number, cells: number, bands: number, finestM: number): void;
  fill(seconds: number): void; plan(): void; amplitudes(band: number): void; patches(band: number): void; waves(x: number, y: number, dx: number, dy: number, count: number, overM: number): void;
  coast(kind: number, heightM: number, periodS: number, way: number, half: number, cells: number, x: number, y: number, seed: number): void; surf(x: number, y: number, dx: number, dy: number, count: number, seconds: number): void;
  foam(seconds: number, wind: number, gusts: number, way: number, half0: number, half1: number, half2: number, half3: number, aheadX: number, aheadY: number, cells: number, fineS: number): void; foam_page(k: number): void; froth(x: number, y: number, dx: number, dy: number, count: number, overM: number): void;
  lace(): void; cover(x: number, y: number, dx: number, dy: number, count: number, life: number, overM: number): void;
  water(chl: number, silt: number, chalk: number, cdom: number, screen: number): void; lit(el: number, az: number, wind: number): void;
  land(place: number, cells: number): void; land_map(): void; land_surf(x: number, y: number, dx: number, dy: number, count: number, seconds: number, overM: number): void;
}
export const seaCore = wasmCore<Core>('sea', () => new URL('./core.wasm', import.meta.url), 'fa5e5c90e0fb');
export const COASTS = ['beach', 'cove', 'islands', 'rocks', 'lagoon'] as const;
export const answer = (c: Core): Float32Array<ArrayBuffer> => new Float32Array(c.memory.buffer, c.at(), c.size()).slice();
/** A band of waves as the passes on the chip take it: `swell`, the way it runs to, or -99 for waves of the wind; `strength` by wind, in halves of m/s. */
export interface Band { cells: number; side: number; first: number; last: number; patch: number; quick: number; along: number; across: number; swell: number; seed: number; strength: Float32Array; amplitudes: Float32Array;   patches: Float32Array }
export interface Plan { height: number; peak: number; choppy: number; ride: number; drawn: number; winds: number; bands: Band[];   finer: Float32Array }
export function planOf(c: Core): Plan {
  c.plan(); const v = answer(c), bits = new Uint32Array(v.buffer), [height, peak, choppy, ride, drawn, n, winds] = v as unknown as [number, number, number, number, number, number, number], from = 7 + 10 * n;
  const bands = Array.from({ length: n }, (_, i): Band => { const o = 7 + 10 * i, [cells, side, first, last, patch, quick, along, across, swell] = v.subarray(o, o + 9) as unknown as [number, number, number, number, number, number, number, number, number]; c.amplitudes(i); const amplitudes = answer(c); c.patches(i); return { cells, side, first, last, patch, quick, along, across, swell, seed: bits[o + 9]!, strength: v.slice(from + i * winds, from + (i + 1) * winds), amplitudes, patches: answer(c) }; });
  return { height, peak, choppy, ride, drawn, winds, bands, finer: v.slice(from + n * winds, from + (n + 1) * winds) };
}
export const PLACES = ['strand', 'stack', 'storm', 'shingle', 'pass', 'cove', 'pool', 'isle'] as const;

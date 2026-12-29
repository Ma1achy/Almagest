/** Single pieces of a planet's rings, by the maker in Rust of cloud/rings-ice-2, run as wasm (core/). This file only asks it. Build: see core/Cargo.toml, then copy ice.wasm here. */
import { wasmCore } from '../engine/wasm';
import { askedAt, CAP, filled, kindWords, parts24, wantWords, type About, type IceKind, type Wanted, ICE } from './kinds';

interface Core { memory: WebAssembly.Memory; room(n: number): number; at(k: number): number; size(k: number): number; place(t: number, steps: number): void; crowd(t: number, n: number): void; shares(): void }
const CORE = wasmCore<Core>('ice', () => new URL('./ice.wasm', import.meta.url), '371b6366dfa4');
export const ICE_MAKER = CORE.version;
/** Words of 32 bits: of a piece (place 3, radius, turn 4 as floats; its number, its own chance (a float), its shape's number or 0xffffffff, whether a pile lies on it), of a node of the tree, of a shape. */
export const PIECE = 12, NODE = 8, SHAPE = 80;
export interface Swarm { pieces: Uint32Array<ArrayBuffer>; nodes: Uint32Array<ArrayBuffer>; shapes: Uint32Array<ArrayBuffer> }
const given = (c: Core, words: readonly ArrayLike<number>[]) => { const n = words.reduce((a, w) => a + w.length, 0), p = c.room(n); let o = 0; const to = new Float64Array(c.memory.buffer, p, n); for (const w of words) { to.set(w, o); o += w.length; } };
const taken = (c: Core, k: number) => new Uint32Array(c.memory.buffer, c.at(k), c.size(k)).slice();
/** Every piece that is wanted at time t (s), its bumps blended between fixed moments: STEPS as the old pictures had them. */
export const STEPS = 112;
export const swarm = (kind: Float64Array, w: Wanted, t: number, steps = STEPS): Swarm => CORE.ask(c => { given(c, [kind, wantWords(w)]); c.place(t, steps); return { pieces: taken(c, 0), nodes: taken(c, 1), shapes: taken(c, 2) }; });
/** Share of the depth that is too small to be drawn, by distance: twenty steps to every tenfold from a metre on. */
export const shares = (kind: Float64Array, w: Wanted): Float32Array => CORE.ask(c => { given(c, [kind, wantWords(w)]); c.shares(); return new Float32Array(taken(c, 3).buffer); });
/** Crowding of its ropes over the mean, at places in metres. */
export const crowd = (kind: Float64Array, x: ArrayLike<number>, y: ArrayLike<number>, t = 0): Float32Array => CORE.ask(c => { given(c, [kind, x, y]); c.crowd(t, x.length); const o = taken(c, 3); return new Float32Array(o.buffer); });
/** One spot in one ring: its numbers for the core, how much deeper it is laid to leave the same open sky, and its crowding in 24 even parts. */
export interface Spot { kind: IceKind; words: Float64Array<ArrayBuffer>; depth: number; fill: number; crowds: number[] }
export function spot(k: IceKind, depth: number, a: About, r: number, way: 1 | -1 = 1, seed = 7): Spot {
  const bare = kindWords(k, depth, a, r, way, seed, 1), crowds = ICE[k].wake > 0 ? parts24(crowd(bare, ...askedAt())) : [1], fill = ICE[k].wake > 0 ? filled(depth, crowds) : 1; return { kind: k, words: kindWords(k, Math.min(fill * depth, CAP), a, r, way, seed), depth, fill, crowds };
}

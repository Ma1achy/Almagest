/** The maker of cloud/crags, whole, in Rust (core/): a mountain lake under walls of rock, a glacial valley between bedded walls, and one wall for each of five rocks. It runs as wasm in the workers that make pages and things. Build: zsh tools/land-makers/build-core.sh crags. */
import { wasmCore, type Exports } from '../../../core/wasm.ts';

/** Its places, in the order of core/src/door.rs, make. */
export const CRAGS = ['lake', 'limestone', 'granite', 'sandstone', 'schist', 'basalt', 'valley'] as const;
export type CragPlace = (typeof CRAGS)[number];
export interface CragCore extends Exports {
  at(): number; size(): number; words(): number; count(): number; make(which: number): void; ground(x: number, y: number, fp: number): number; top(x: number, y: number, fp: number): number; high(x: number, y: number): number;
  gap(x: number, y: number, z: number, fp: number): number; paint(x: number, y: number, z: number, nx: number, ny: number, nz: number, fp: number): void; tint(x: number, y: number, fp: number): void;
  lay(): void; mesh(k: number, share: number): void; tree(seed: number, share: number): void; ray(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, wide: number): void;
}
const core = wasmCore<CragCore>('crags', () => new URL('./crags.wasm', import.meta.url), '45f58711983f');
export const CRAG_MAKER = core.version;
export const told = (c: CragCore): Float32Array<ArrayBuffer> => new Float32Array(c.memory.buffer.slice(c.at(), c.at() + 4 * c.size()));
export const wordsOf = (c: CragCore): Uint32Array<ArrayBuffer> => new Uint32Array(c.memory.buffer.slice(c.words(), c.words() + 4 * c.count()));
type V = [number, number, number];
/** The old camera: its place, m, the way it looks, the angle across, rad; and the way to the sun. */
export interface CragScene { eye: V; fwd: V; across: number; sun: V }
let of: CragPlace | '' = '', is: CragScene | null = null, laid = false;
/** One place is held. */
export function askCrag<T>(id: CragPlace, f: (c: CragCore) => T): T {
  if (of && of !== id) core.drop(); const had = of === id; of = '';
  const made = core.ask(c => { if (!had) { c.make(CRAGS.indexOf(id)); const v = told(c), at = (i: number): V => [v[i]!, v[i + 1]!, v[i + 2]!]; is = { eye: at(0), fwd: at(3), across: v[6]!, sun: at(7) }; laid = false; } return f(c); }); of = id; return made;
}
export function cragScene(id: CragPlace): CragScene { askCrag(id, () => 0); return is!; }
/** The same with its trees and stones laid: the bed of the lake is seen with the stones on it, and its ground banks against them. */
export const askLaid = <T>(id: CragPlace, f: (c: CragCore) => T): T => askCrag(id, c => { if (!laid) { c.lay(); laid = true; } return f(c); });
/** Numbers for each thing of `things`: its mesh, the rows of its matrix 12, its tint 3. */
export const THING = 16;
export function things(id: CragPlace): { rows: Float32Array; corners: Uint32Array } { return askCrag(id, c => { c.lay(); laid = true; return { rows: told(c), corners: wordsOf(c) }; }); }
/** A mesh: seven words a corner (place and way outward as floats, colour as roots of its shares), then three corners a face. `leaf`: light passes through it. */
export interface CragMesh { corners: Uint32Array; faces: Uint32Array; leaf: boolean }
const read = (c: CragCore): CragMesh => { const [n, , leaf] = told(c), w = wordsOf(c); return { corners: w.slice(0, 7 * n!), faces: w.slice(7 * n!), leaf: !!leaf }; };
/** `k` below 0: a conifer by itself, without its place. */
export const meshOf = (id: CragPlace, k: number, share: number): CragMesh => k < 0 ? core.ask(c => { c.tree(-1 - k, share); return read(c); }) : askLaid(id, c => { c.mesh(k, share); return read(c); });

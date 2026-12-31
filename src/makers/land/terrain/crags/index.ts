// source: cloud/crags
import { madeRecord } from '../../../../core/loading/maker-request.ts';
import { wasmCore, type Exports } from '../../../../core/loading/wasm.ts';

export const CRAGS = ['lake', 'limestone', 'granite', 'sandstone', 'schist', 'basalt', 'valley'] as const;
export type CragPlace = (typeof CRAGS)[number];
export interface CragCore extends Exports {
  at(): number; size(): number; words(): number; count(): number; make(which: number): number; ground(x: number, y: number, fp: number): number; top(x: number, y: number, fp: number): number; high(x: number, y: number): number;
  cover?(x: number, y: number, z: number, nx: number, ny: number, nz: number, fp: number): void;
  gap(x: number, y: number, z: number, fp: number): number; paint(x: number, y: number, z: number, nx: number, ny: number, nz: number, fp: number): void; tint(x: number, y: number, fp: number): void;
  settle(): void; lay(): void; mesh(k: number, share: number): number; tree(seed: number, share: number): void; ray(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, wide: number): void;
}
const core = wasmCore<CragCore>('crags', () => new URL('./crags.wasm', import.meta.url), '29b6ebc2196c');
export const CRAG_MAKER = core.version;
export const cragSoon = () => core.soon();
export const told = (c: CragCore): Float32Array<ArrayBuffer> => new Float32Array(c.memory.buffer.slice(c.at(), c.at() + 4 * c.size()));
export const wordsOf = (c: CragCore): Uint32Array<ArrayBuffer> => new Uint32Array(c.memory.buffer.slice(c.words(), c.words() + 4 * c.count()));
type V = [number, number, number];
export interface CragScene { eye: V; fwd: V; across: number; sun: V }
interface CragInstance { maker: CragCore; scene: CragScene; laid: boolean; settled: boolean }
const instances = new Map<CragPlace, CragInstance>();
function instance(id: CragPlace): CragInstance {
  const held = instances.get(id);
  if (held) return held;
  const maker = core.own();
  madeRecord(maker.make(CRAGS.indexOf(id)), id);
  const v = told(maker), at = (i: number): V => [v[i]!, v[i + 1]!, v[i + 2]!];
  const scene = { eye: at(0), fwd: at(3), across: v[6]!, sun: at(7) };
  const created = { maker, scene, laid: false, settled: false };
  instances.set(id, created);
  return created;
}
export function askCrag<T>(id: CragPlace, f: (c: CragCore) => T): T { return f(instance(id).maker); }
export function cragScene(id: CragPlace): CragScene { return instance(id).scene; }
export function askLaid<T>(id: CragPlace, f: (c: CragCore) => T): T {
  const place = instance(id);
  if (!place.laid) { place.maker.lay(); place.laid = true; }
  return f(place.maker);
}
// source: cloud/crags lake.rs and valley.rs, the stones too small to stand on their own shelter and colour the ground no further from the feet
const SMALL_STONES_M = 120;
export function askAt<T>(id: CragPlace, xM: number, yM: number, f: (c: CragCore) => T): T {
  const place = instance(id);
  if (!place.settled && Math.hypot(xM, yM) < SMALL_STONES_M) { place.maker.settle(); place.settled = true; }
  return f(place.maker);
}
export const THING = 16;
export function things(id: CragPlace): { rows: Float32Array; corners: Uint32Array } {
  const place = instance(id);
  place.maker.lay();
  place.laid = true;
  return { rows: told(place.maker), corners: wordsOf(place.maker) };
}
export interface CragMesh { corners: Uint32Array; faces: Uint32Array; leaf: boolean }
const read = (c: CragCore): CragMesh => { const [n, , leaf] = told(c), w = wordsOf(c); return { corners: w.slice(0, 7 * n!), faces: w.slice(7 * n!), leaf: !!leaf }; };
export const meshOf = (id: CragPlace, k: number, share: number): CragMesh => k < 0 ? core.ask(c => { c.tree(-1 - k, share); return read(c); }) : askLaid(id, c => { madeRecord(c.mesh(k, share), `crag mesh ${k}`); return read(c); });

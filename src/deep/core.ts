/** Clouds and light inside a gas giant, by the maker in Rust of cloud/giant-descent, run as wasm (core/). This file only asks it. Build: see core/Cargo.toml, then copy deep.wasm here. */
import { wasmCore } from '../engine/wasm';
import { pageAt, type Site } from './site';

interface Core { memory: WebAssembly.Memory; room(n: number): number; at(): number; size(): number; planet(rows: number, decks: number, ring: number): void; level(n: number, cell: number, nz: number, ln: number, lnz: number): void; fine(n: number, cell: number, nz: number): void; blocks(l: number, n: number): void; star(l: number, rounds: number): number; suns(n: number, nz: number): void; light(l: number, n: number): void; stale(l: number): void; flash(n: number): number; lumps(): void }
const CORE = wasmCore<Core>('deep', () => new URL('./deep.wasm', import.meta.url), '6971226b74bc');
export const DEEP_MAKER = CORE.version;
/** Levels of the decks, the finest first. `n` cells of `cell` units a side and `nz` layers, as rays see them; `step`: how much wider the cells are that are laid at once; its light: `ln` cells a side, `lz` layers in the clouds. */
export interface Level { n: number; cell: number; nz: number; step: 1 | 2; ln: number; lz: number; /** Light in the clouds at the old maker's spacing: places a side, layers. */ sn: number; sz: number }
/** `NEAR` of the old maker, with the light of the whole place in wider cells. */
export const LEVELS: readonly Level[] = [{ n: 640, cell: .5, nz: 200, step: 2, ln: 128, lz: 44, sn: 256, sz: 88 }, { n: 896, cell: 1.5, nz: 132, step: 2, ln: 128, lz: 36, sn: 320, sz: 72 }, { n: 768, cell: 8, nz: 60, step: 2, ln: 128, lz: 22, sn: 256, sz: 44 }, { n: 512, cell: 48, nz: 40, step: 1, ln: 128, lz: 17, sn: 256, sz: 34 }];
/** Cells of a block each way. */
export const BLOCK = 8;
const line = (a: number, b: number, n: number) => Float32Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1));
/** Heights of the light's layers: even in the clouds, growing past them to the top of the gas and to its floor (scene.py, Scene). */
export function lightLayers(s: Site['head'], lz: number): Float32Array<ArrayBuffer> {
  const zl = Array.from({ length: lz }, (_, i) => s.zb + (s.zt - s.zb) * i / (lz - 1)), up = [s.zt], down = [s.zb]; let d = zl[1]! - zl[0]!;
  while (up[up.length - 1]! < s.top) { d *= 1.32; up.push(up[up.length - 1]! + d); } d = zl[1]! - zl[0]!; while (down[down.length - 1]! > s.deep) { d *= 1.32; down.push(down[down.length - 1]! - d); }
  up[up.length - 1] = Math.max(s.top, up[up.length - 2]! + 1e-2 * s.u); down[down.length - 1] = Math.min(s.deep, down[down.length - 2]! - 1e-2 * s.u); return Float32Array.from([...down.slice(1).reverse(), ...zl, ...up.slice(1)]);
}
const given = (c: Core, ...a: ArrayLike<number>[]) => { const n = a.reduce((q, x) => q + x.length, 0), at = c.room(n), to = new Float32Array(c.memory.buffer, at, n); let o = 0; for (const x of a) { to.set(x, o); o += x.length; } }, taken = (c: Core) => new Uint32Array(c.memory.buffer, c.at(), c.size()).slice(), floats = (c: Core) => new Float32Array(taken(c).buffer);
/** Star over the place: sines and cosines of its height and bearing from north as a way east, north, up. */
export function planet(s: Site, star: readonly number[]): void { const h = s.head, R = Math.fround(h.radiusKm); CORE.ask(c => { given(c, [h.u, R, h.radiusKm - R, h.storm, h.seed, h.hazeG, h.z0, h.dz, h.zb, h.zt, ...star, ...h.pole], s.numbers); c.planet(h.rows, h.decks, h.ring); }); }
export const layers = (s: Site['head'], n: number) => line(s.zb, s.zt, n);
/** Lays a level at its wider cells. Blocks that hold anything: 513 words each, its number and its cells. */
export function level(s: Site, l: number): Uint32Array<ArrayBuffer> {
  const L = LEVELS[l]!, h = s.head, n = L.n / L.step, nz = L.nz / L.step, p = pageAt(s.pages[l]!, h.pages[l]!.n, n), light = lightLayers(h, L.lz); return CORE.ask(c => { given(c, layers(h, nz), p, light); c.level(n, L.cell * L.step * h.u, nz, L.ln, light.length); return taken(c); });
}
/** Makes a level's fine cells ready to be asked for. Levels in their order. */
export function fine(s: Site, l: number): void { const L = LEVELS[l]!, p = pageAt(s.pages[l]!, s.head.pages[l]!.n, L.n); CORE.ask(c => { given(c, layers(s.head, L.nz), p); c.fine(L.n, L.cell * s.head.u, L.nz); }); }
/** Fine blocks of a level by their numbers, 512 words each. */
export const blocks = (l: number, ids: ArrayLike<number>): Uint32Array<ArrayBuffer> => CORE.ask(c => { given(c, ids); c.blocks(l, ids.length); return taken(c); });
/** The star's light on a level, 19 numbers a cell; the widest first. */
export const star = (l: number, rounds = 10): { light: Float32Array; left: number } => CORE.ask(c => { const left = c.star(l, rounds); return { light: floats(c), left }; });
/** Makes the light at the old spacing ready to be asked for: after `star` and `fine` of all levels. */
export function suns(s: Site): void { LEVELS.forEach(L => { const z = lightLayers(s.head, L.sz); CORE.ask(c => { given(c, z); c.suns(L.sn, z.length); }); }); }
/** Light of blocks of 4 places by their numbers, 64 times 19 numbers each; `anew`: new cells lie in the star's way. */
export const light = (l: number, ids: ArrayLike<number>, anew: boolean): Float32Array => CORE.ask(c => { if (anew) c.stale(l); given(c, ids); c.light(l, ids.length); return floats(c); });
export const flash = (points: ArrayLike<number>): Float32Array => CORE.ask(c => { given(c, points); c.flash(points.length / 4); return floats(c); });
export const lumps = (): Float32Array => CORE.ask(c => { c.lumps(); return floats(c); });

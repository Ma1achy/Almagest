/** The old sea as the plan of the wave passes (kinds/planet/sea/pass.ts): its own bands, strengths and amplitudes (makers/sea/core/src/tiles.rs), made in a worker. */
import type { SeaPlan } from '../../kinds/planet/sea/pass';
import { half, whole } from '../../kinds/planet/data';
import { answer, planOf, seaCore, type Core } from './core';

/** Tiles of 256 by 256 in five bands down to 12 mm, as its `Plan`; that has 512, twice what the pass's transform holds. */
export const CELLS = 256, BANDS = 5, FINEST_M = 0.012, WINDS = 161;
export interface Made { bands: SeaPlan['bands']; amp: Float32Array<ArrayBuffer>; table: Float32Array<ArrayBuffer>; /** How the patches of each band lie. */ lie: Float32Array<ArrayBuffer>; height: number; choppy: number; /** Wave number of the highest waves, 1/m. */ peak: number; /** Height variance of each band, m2, at the wind it is made for. */ tall: number[] }
/** What a sea is grown from. The wind is the one it is made for; `table` holds how strong each band is at others. */
export interface Asked { gravity: number; wind: number; fetchM: number; hours: number; depthM: number; seed: number }
export function make(c: Core, q: Asked, cells = CELLS, bands = BANDS, finest = FINEST_M): Made {
  c.sea(q.gravity, q.wind, 0, q.fetchM, q.hours, q.depthM, q.seed, cells, bands, finest); c.fill(0); const p = planOf(c), amp = new Float32Array(bands * cells * cells * 2), table = new Float32Array(WINDS * (bands + 1)), lie = new Float32Array(bands * 4 * 256 * 256);
  p.bands.forEach((b, i) => { amp.set(b.amplitudes, i * cells * cells * 2); table.set(b.strength, i * WINDS); lie.set(b.patches, i * 4 * 256 * 256); }); table.set(p.finer, bands * WINDS);
  return { bands: p.bands.map(b => ({ L: b.side, k0: b.first, S: b.patch, quick: b.quick, up: b.along, side: b.across, swell: b.swell, seed: b.seed })), amp, table, lie, height: p.height, choppy: p.choppy, peak: p.peak, tall: p.bands.map(b => b.amplitudes.reduce((s, x) => s + x * x, 0) / 4) };
}
/** In a worker: the page does not stand still for it. */
export const madeHere = (q: Asked): Made => seaCore.ask(c => make(c, q));

/** The sheet that foam opens in (makers/sea/core/water/src/foam.rs), as squares of 256 for a texture of half numbers: sixteen with the map, 4 by 4, each with its smaller copies down to 8 cells; and one with the
 * copies smaller than that side by side. Of a cell: its hidden number, the spread of it over the cell, lumps, and what the first left over. `level`: 27 footprints by 33 shares. */
export interface Sheet { level: Float32Array<ArrayBuffer>; squares: Uint16Array<ArrayBuffer>[] }
export const SHEET_SQUARES = 17;
export function sheet(c: Core): Sheet {
  c.lace(); const all = answer(c), level = all.slice(0, 891), squares: Uint16Array<ArrayBuffer>[] = []; let map = all.subarray(891) as Float32Array;
  const last = new Uint16Array(4 * 256 * 256), cell = (o: Uint16Array, at: number, m: Float32Array, i: number) => { const u = m[3 * i]!, first = half(u); o[at] = first; o[at + 1] = half(Math.max(m[3 * i + 1]! - u * u, 0)); o[at + 2] = half(m[3 * i + 2]!); o[at + 3] = half(u - whole(first)); };
  for (let z = 0, n = 1024; z <= 8; z++, n /= 2) {
    if (z <= 5) { const s = n / 4, o = new Uint16Array(4 * 16 * s * s); for (let q = 0; q < 16; q++) for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) cell(o, 4 * ((q * s + y) * s + x), map, ((q >> 2) * s + y) * n + (q & 3) * s + x); squares.push(o); }
    else for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) cell(last, 4 * (y * 256 + x + 32 - 2 * n), map, y * n + x);
    const h = n / 2, next = new Float32Array(3 * h * h); if (z < 8) for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) for (let k = 0; k < 3; k++) next[3 * (y * h + x) + k] = 0.25 * (map[3 * (2 * y * n + 2 * x) + k]! + map[3 * (2 * y * n + 2 * x + 1) + k]! + map[3 * ((2 * y + 1) * n + 2 * x) + k]! + map[3 * ((2 * y + 1) * n + 2 * x + 1) + k]!); map = next;
  }
  return { level, squares: [...squares, last] };
}
export const sheetHere = (): Sheet => seaCore.ask(sheet);
/** What the old water is made of (makers/sea/core/water/src/lib.rs `Record`), and its light through three channels, each with its shares of 31 bands from 0.40 to 0.70 um: 50 rows of three, as the core's `water` has them. */
export interface InWater { chl: number; silt: number; chalk: number; cdom: number }
export const WATER_BANDS = 31, WATER_ROWS = 50;
export function lightIn(c: Core, w: InWater, shares: readonly number[][]): Float32Array<ArrayBuffer> { new Float32Array(c.memory.buffer, c.room(3 * WATER_BANDS), 3 * WATER_BANDS).set(shares.flat()); c.water(w.chl, w.silt, w.chalk, w.cdom, 0); return answer(c); }

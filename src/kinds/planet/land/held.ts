/**
 * Heights for the page's own thread read from the pages that came for the picture: for the ground as it is drawn, and as the only heights where only a worker can make the ground (cores and
 * old makers that take seconds).
 * The store hands each page over as it takes it in; a place is asked of the finest one held there. Finer ones under the eye come before it is near, as the picture needs them too.
 */
import type { V3 } from '../../../core/sunlight';
import { CELLS, STORE, faceOf, texelM } from '../../../core/cube';
import type { Page } from './pack';
import { PAINTED } from './paint';
import { listOf, type Land } from './relief';
import type { Soil } from '../../small/bed';

/** Pages of one ground, 19 kB each, and the deepest level held: finer than that no camera's height needs, and the number of a page's place stays whole. */
const MOST = 600, DEEP = 21;
interface Held { mid: number; h: Float32Array; /** How far under what it says the ground may be, m: a texel's width on its steepest slope. */ slack: number; /** Width of a sample, m. */ sampleM: number; /** What the ground is, at every fourth texel (as in a page): shares, the fifth of them, water. */ names: Page['names']; soil: Uint8Array }
interface At { face: number; level: number; i: number; j: number }
const grounds = new Map<string, Map<number, Held>>();
export const heldGrounds = () => grounds as ReadonlyMap<string, ReadonlyMap<number, Held>>;
/** Goes up whenever a page of any ground came: heights kept from before may be coarser. */
export let heldCount = 0;
const keyOf = (land: Land, radiusM: number) => JSON.stringify([land, radiusM]);
const place = (p: At) => ((p.face * 32 + p.level) * 2 ** 21 + p.i) * 2 ** 21 + p.j;
const SOILS = CELLS / 4 + 1;
const isFace = (k: number) => k % (32 * 2 ** 42) === 0;

export function holdPage(land: Land, radiusM: number, at: At, page: Page): void {
  if (at.level > DEEP) return;
  const key = keyOf(land, radiusM); let all = grounds.get(key);
  if (!all) { if (grounds.size > 11) grounds.delete(grounds.keys().next().value!); grounds.set(key, all = new Map()); }
  const h = new Float32Array(STORE * STORE); for (let k = 0; k < h.length; k++) h[k] = page.height[2 * k]!;
  const soil = new Uint8Array(6 * SOILS * SOILS); for (let b = 0; b < SOILS; b++) for (let a = 0; a < SOILS; a++) { const k = 4 * ((4 * b + 1) * STORE + 4 * a + 1); soil.set([page.share[k]!, page.share[k + 1]!, page.share[k + 2]!, page.share[k + 3]!, page.state[k + 3]!, page.state[k + 2]!], 6 * (b * SOILS + a)); }
  heldCount++;
  all.set(place(at), { mid: page.midM, h, slack: texelM(radiusM, at.level) * page.steepest, sampleM: texelM(radiusM, at.level), names: page.names, soil });
  // The six faces stay; of the others the one goes that nobody asked of for longest.
  if (all.size > MOST) for (const k of all.keys()) if (!isFace(k)) { all.delete(k); break; }
}
/** Whether its six faces are there. */
export function heldWhole(land: Land, radiusM: number): boolean { const all = grounds.get(keyOf(land, radiusM)); return !!all && [0, 1, 2, 3, 4, 5].every(face => all.has(place({ face, level: 0, i: 0, j: 0 }))); }
/** Height over the sphere, m, that the ground has there at least, by the finest page held; 0 before any came. At least: else a coarse page lifts the eye off a valley's floor before the fine ones are there. */
export function heldHeight(land: Land, radiusM: number): (d: V3) => number { const f = drawnHeight(land, radiusM); return d => { const p = f(d); return p ? p.high - p.slack : 0; }; }
/** The ground as the finest page held has it: its height, m, by how much that may be off, and how wide its samples are. Null before any came. */
export interface Drawn { high: number; slack: number; sampleM: number }
export function drawnHeight(land: Land, radiusM: number): (d: V3) => Drawn | null {
  const key = keyOf(land, radiusM);
  return d => {
    const at = finest(key, d); if (!at) return null;
    const { x, y, found: { h, mid, slack, sampleM } } = at, a = Math.floor(x), b = Math.floor(y), s = x - a, t = y - b, o = b * STORE + a;
    return { high: mid + (h[o]! * (1 - s) + h[o + 1]! * s) * (1 - t) + (h[o + STORE]! * (1 - s) + h[o + STORE + 1]! * s) * t, slack, sampleM };
  };
}
/** The finest page held at a place, and where in it, in texels. */
function finest(key: string, d: V3): { found: Held; x: number; y: number } | null {
  const all = grounds.get(key), { face, u, v } = faceOf(d); if (!all) return null;
  let found: Held | undefined, name = 0, x = 0, y = 0;
  for (let level = 0; level <= DEEP; level++) {
    const n = 2 ** level, X = (u + 1) / 2 * n, Y = (v + 1) / 2 * n, i = Math.min(n - 1, Math.floor(X)), j = Math.min(n - 1, Math.floor(Y)), at = place({ face, level, i, j }), p = all.get(at);
    // A coarse page may have gone while its finer ones are asked for.
    if (p) { found = p; name = at; x = (X - i) * CELLS + 1; y = (Y - j) * CELLS + 1; }
  }
  if (!found) return null;
  all.delete(name); all.set(name, found); return { found, x, y };
}
/** What the ground is there, by the same page; null before any came. */
export function heldSoil(land: Land, radiusM: number, d: V3): Soil | null {
  const at = finest(keyOf(land, radiusM), d); if (!at) return null;
  const { names, soil } = at.found, o = 6 * (Math.round((at.y - 1) / 4) * SOILS + Math.round((at.x - 1) / 4)); return soilOf(names, soil.subarray(o, o + 4), soil[o + 4]!, soil[o + 5]!, listOf(land));
}
/** One texel of a page in words. `list`: the substances its numbers name. */
export function soilOf(names: Page['names'], share: ArrayLike<number>, fifth: number, water: number, list: ReturnType<typeof listOf>): Soil {
  if (names[0] === PAINTED) return { sent: [0, 1, 2].map(c => (share[c]! / 255) ** 2) as unknown as [number, number, number], water: water / 255 };
  const w = [0, 1, 2, 3].map(c => share[c]! / 255).concat(fifth / 255), all = w.reduce((a, x) => a + x, 0) || 1;
  // A list shorter than five names its last ones for nothing.
  return { of: names.flatMap((n, c) => w[c]! > 0 && list[n] ? [[list[n]!, w[c]! / all] as const] : []), water: water / 255 };
}

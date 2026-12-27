/**
 * Heights for the page's own thread read from the pages that came for the picture: for the ground as it is drawn, and as the only heights where only a worker can make the ground (cores and
 * old makers that take seconds).
 * The store hands each page over as it takes it in; a place is asked of the finest one held there. Finer ones under the eye come before it is near, as the picture needs them too.
 */
import type { V3 } from '../../../../core/light/sunlight';
import { CELLS, STORE, direction, faceOf, nodeAt, texelM } from '../../../../core/math/cube';
import type { Page } from '../page/pack';
import type { Patch } from './patch';
import { PAINTED } from '../page/paint';
import { listOf, type Land } from './relief';
import type { Soil } from '../../../small/ground/bed';

/** Samples kept of one ground, as many as 600 pages have, and the deepest level held: finer than that no camera's height needs, and the number of a page's place stays whole. */
const MOST = 600 * STORE * STORE, ROOMY = .9 * MOST, DEEP = 21;
/** `side`: samples in a row; `edge`: how many of them lie before the page's own first; `cells`: samples across the page. */
interface Held { mid: number; h: Float32Array; side: number; edge: number; cells: number; /** How far under what it says the ground may be, m: a texel's width on its steepest slope. */ slack: number; /** Width of a sample, m. */ sampleM: number; /** What the ground is, as its page or patch has it, and that read at a sample. */ soil: Uint8Array | Float32Array; soilAt(x: number, y: number): Soil }
interface At { face: number; level: number; i: number; j: number }
const grounds = new Map<string, Map<number, Held>>(), samples = new WeakMap<Map<number, Held>, number>(), feet = new WeakMap<Map<number, Held>, V3>();
export const heldGrounds = () => grounds as ReadonlyMap<string, ReadonlyMap<number, Held>>;
/** Goes up whenever a page of any ground came: heights kept from before may be coarser. */
export let heldCount = 0;
const keyOf = (land: Land, radiusM: number) => JSON.stringify([land, radiusM]);
const place = (p: At) => ((p.face * 32 + p.level) * 2 ** 21 + p.i) * 2 ** 21 + p.j;
const SOILS = CELLS / 4 + 1;
const isFace = (k: number) => k % (32 * 2 ** 42) === 0;
const placed = (name: number): At => ({ face: Math.floor(name / (32 * 2 ** 42)), level: Math.floor(name / 2 ** 42) % 32, i: Math.floor(name / 2 ** 21) % 2 ** 21, j: name % 2 ** 21 });
function widthsAway(name: number, from: V3) {
  const { face, level, i, j } = placed(name), middle = direction(face, nodeAt(level, (i + .5) * CELLS), nodeAt(level, (j + .5) * CELLS));
  return Math.hypot(...middle.map((x, k) => x - from[k]!)) * 2 ** level;
}
/** The six faces stay; of the others those go that lie farthest from the place asked for last, in widths of their own: what is left has every level there. */
function makeRoom(all: Map<number, Held>, much: number) {
  const from = feet.get(all), names = [...all.keys()].filter(k => !isFace(k));
  if (from) {
    const away = new Map(names.map(k => [k, widthsAway(k, from)]));
    names.sort((a, b) => away.get(b)! - away.get(a)!);
  }
  for (const name of names) {
    if (much <= ROOMY) break;
    much -= all.get(name)!.h.length;
    all.delete(name);
  }
  return much;
}

/** `page`: whole, or a patch, whose heights are those of the ground that the bare picture draws. */
export function holdPage(land: Land, radiusM: number, at: At, page: Page | Patch): void {
  if (at.level > DEEP) return;
  const key = keyOf(land, radiusM), name = place(at), one = 'heightM' in page ? ofPatch(land, radiusM, at, page) : ofPage(land, radiusM, at, page); let all = grounds.get(key);
  if (!all) { if (grounds.size > 11) grounds.delete(grounds.keys().next().value!); grounds.set(key, all = new Map()); }
  const had = all.get(name);
  // A patch says less than the whole page that came before it.
  if (had && had.h.length > one.h.length) return;
  heldCount++;
  let much = (samples.get(all) ?? 0) + one.h.length - (had?.h.length ?? 0);
  all.set(name, one);
  if (much > MOST) much = makeRoom(all, much);
  samples.set(all, much);
}
function ofPage(land: Land, radiusM: number, at: At, page: Page): Held {
  const h = new Float32Array(STORE * STORE); for (let k = 0; k < h.length; k++) h[k] = page.height[2 * k]!;
  // Shares, the fifth of them and water, at every fourth texel as in a page.
  const soil = new Uint8Array(6 * SOILS * SOILS); for (let b = 0; b < SOILS; b++) for (let a = 0; a < SOILS; a++) { const k = 4 * ((4 * b + 1) * STORE + 4 * a + 1); soil.set([page.share[k]!, page.share[k + 1]!, page.share[k + 2]!, page.share[k + 3]!, page.state[k + 3]!, page.state[k + 2]!], 6 * (b * SOILS + a)); }
  const { names, midM: mid } = page;
  return { mid, h, soil, side: STORE, edge: 1, cells: CELLS, slack: texelM(radiusM, at.level) * page.steepest, sampleM: texelM(radiusM, at.level),
    soilAt: (x, y) => { const o = 6 * (Math.round((y - 1) / 4) * SOILS + Math.round((x - 1) / 4)); return soilOf(names, soil.subarray(o, o + 4), soil[o + 4]!, soil[o + 5]!, listOf(land)); } };
}
function ofPatch(land: Land, radiusM: number, at: At, { heightM, shares, waters }: Patch): Held {
  const side = Math.sqrt(heightM.length), h = Float32Array.from(heightM), list = listOf(land);
  let slack = 0;
  h.forEach((v, k) => { if (k % side) slack = Math.max(slack, Math.abs(v - h[k - 1]!)); if (k >= side) slack = Math.max(slack, Math.abs(v - h[k - side]!)); });
  return { mid: 0, h, soil: shares, side, edge: 0, cells: side - 1, slack, sampleM: texelM(radiusM, at.level) * CELLS / (side - 1),
    soilAt: (x, y) => { const k = Math.round(y) * side + Math.round(x), own = shares.subarray(k * list.length, (k + 1) * list.length), all = own.reduce((a, v) => a + v, 0) || 1; return { of: list.flatMap((what, q) => own[q]! > 0 ? [[what, own[q]! / all] as const] : []), water: waters[k]! }; } };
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
    const { x, y, found: { h, mid, slack, sampleM, side } } = at, a = Math.min(Math.floor(x), side - 2), b = Math.min(Math.floor(y), side - 2), s = x - a, t = y - b, o = b * side + a;
    return { high: mid + (h[o]! * (1 - s) + h[o + 1]! * s) * (1 - t) + (h[o + side]! * (1 - s) + h[o + side + 1]! * s) * t, slack, sampleM };
  };
}
/** The finest page held at a place, and where in it, in texels. */
function finest(key: string, d: V3): { found: Held; x: number; y: number } | null {
  const all = grounds.get(key), { face, u, v } = faceOf(d); if (!all) return null;
  feet.set(all, d);
  let found: Held | undefined, x = 0, y = 0;
  for (let level = 0; level <= DEEP; level++) {
    const n = 2 ** level, X = (u + 1) / 2 * n, Y = (v + 1) / 2 * n, i = Math.min(n - 1, Math.floor(X)), j = Math.min(n - 1, Math.floor(Y)), at = place({ face, level, i, j }), p = all.get(at);
    // A coarse page may have gone while its finer ones are asked for.
    if (p) { found = p; x = (X - i) * p.cells + p.edge; y = (Y - j) * p.cells + p.edge; }
  }
  return found ? { found, x, y } : null;
}
/** What the ground is there, by the same page; null before any came. */
export function heldSoil(land: Land, radiusM: number, d: V3): Soil | null {
  const at = finest(keyOf(land, radiusM), d);
  return at && at.found.soilAt(at.x, at.y);
}
/** One texel of a page in words. `list`: the substances its numbers name. */
export function soilOf(names: Page['names'], share: ArrayLike<number>, fifth: number, water: number, list: ReturnType<typeof listOf>): Soil {
  if (names[0] === PAINTED) return { sent: [0, 1, 2].map(c => (share[c]! / 255) ** 2) as unknown as [number, number, number], water: water / 255 };
  const w = [0, 1, 2, 3].map(c => share[c]! / 255).concat(fifth / 255), all = w.reduce((a, x) => a + x, 0) || 1;
  // A list shorter than five names its last ones for nothing.
  return { of: names.flatMap((n, c) => w[c]! > 0 && list[n] ? [[list[n]!, w[c]! / all] as const] : []), water: water / 255 };
}

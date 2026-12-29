import { hypot, two } from '../../../../../core/math/det';
import { BoundedMap } from '../../../../../core/memory/cache';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { CELLS, DEEPEST, STORE, direction, faceOf, nodeAt, texelM } from '../../../../../core/math/geometry/cube';
import type { Page } from '../pack';
export interface GroundPatch { heightM: Float64Array; shares: Float32Array; waters: Float32Array }
import { PAINTED } from '../paint';
import { listOf, type Land } from './relief';
import type { Soil } from '../../../../../core/physics/matter/substances/land-light';

const MOST = 600 * STORE * STORE, ROOMY = .9 * MOST;
interface Held {
  mid: number;
  h: Float32Array;
  side: number;
  edge: number;
  cells: number;
  slack: number;
  sampleM: number;
  soil: Uint8Array | Float32Array;
  soilAt(x: number, y: number): Soil;
}
interface At { face: number; level: number; i: number; j: number }
const grounds = new BoundedMap<string, Map<number, Held>>(12), samples = new WeakMap<Map<number, Held>, number>(), feet = new WeakMap<Map<number, Held>, Vector3>();
export const heldGrounds = () => grounds as ReadonlyMap<string, ReadonlyMap<number, Held>>;
export let heldCount = 0;
const keyOf = (land: Land, radiusM: number) => JSON.stringify([land, radiusM]);
// source: six faces times the geometric sum of 4^k for k below the level, ending below 2^53 at level 25
const first = (level: number) => 2 * (two(2 * level) - 1);
const place = ({ face, level, i, j }: At) => first(level) + (face * two(level) + i) * two(level) + j;
const SOILS = CELLS / 4 + 1;
const isFace = (key: number) => key < first(1);
function placed(name: number): At {
  let level = DEEPEST;
  while (level > 0 && first(level) > name) level--;
  const local = name - first(level), side = two(level);
  return { face: Math.floor(local / (side * side)), level, i: Math.floor(local / side) % side, j: local % side };
}
function widthsAway(name: number, from: Vector3) {
  const { face, level, i, j } = placed(name), middle = direction(face, nodeAt(level, (i + .5) * CELLS), nodeAt(level, (j + .5) * CELLS));
  return hypot(middle[0] - from[0], middle[1] - from[1], middle[2] - from[2]) * two(level);
}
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

export function holdPage(land: Land, radiusM: number, at: At, page: Page | GroundPatch): void {
  if (at.level > DEEPEST) return;
  const key = keyOf(land, radiusM), name = place(at), one = 'heightM' in page ? ofPatch(land, radiusM, at, page) : ofPage(land, radiusM, at, page);
  const all = grounds.getOrMake(key, () => new Map());
  const had = all.get(name);
  if (had && had.h.length > one.h.length) return;
  heldCount++;
  let much = (samples.get(all) ?? 0) + one.h.length - (had?.h.length ?? 0);
  all.set(name, one);
  if (much > MOST) much = makeRoom(all, much);
  samples.set(all, much);
}
function ofPage(land: Land, radiusM: number, at: At, page: Page): Held {
  const h = new Float32Array(STORE * STORE); for (let k = 0; k < h.length; k++) h[k] = page.height[2 * k]!;
  const soil = new Uint8Array(6 * SOILS * SOILS); for (let b = 0; b < SOILS; b++) for (let a = 0; a < SOILS; a++) { const k = 4 * ((4 * b + 1) * STORE + 4 * a + 1); soil.set([page.share[k]!, page.share[k + 1]!, page.share[k + 2]!, page.share[k + 3]!, page.state[k + 3]!, page.state[k + 2]!], 6 * (b * SOILS + a)); }
  const { names, midM: mid } = page;
  return { mid, h, soil, side: STORE, edge: 1, cells: CELLS, slack: texelM(radiusM, at.level) * page.steepest, sampleM: texelM(radiusM, at.level),
    soilAt: (x, y) => { const o = 6 * (Math.round((y - 1) / 4) * SOILS + Math.round((x - 1) / 4)); return soilOf(names, soil.subarray(o, o + 4), soil[o + 4]!, soil[o + 5]!, listOf(land)); } };
}
function ofPatch(land: Land, radiusM: number, at: At, { heightM, shares, waters }: GroundPatch): Held {
  const side = Math.sqrt(heightM.length), h = Float32Array.from(heightM), list = listOf(land);
  let slack = 0;
  h.forEach((v, k) => { if (k % side) slack = Math.max(slack, Math.abs(v - h[k - 1]!)); if (k >= side) slack = Math.max(slack, Math.abs(v - h[k - side]!)); });
  return { mid: 0, h, soil: shares, side, edge: 0, cells: side - 1, slack, sampleM: texelM(radiusM, at.level) * CELLS / (side - 1),
    soilAt: (x, y) => { const k = Math.round(y) * side + Math.round(x), own = shares.subarray(k * list.length, (k + 1) * list.length), all = own.reduce((a, v) => a + v, 0) || 1; return { of: list.flatMap((what, q) => own[q]! > 0 ? [[what, own[q]! / all] as const] : []), water: waters[k]! }; } };
}
export function heldWhole(land: Land, radiusM: number): boolean { const all = grounds.get(keyOf(land, radiusM)); return !!all && [0, 1, 2, 3, 4, 5].every(face => all.has(place({ face, level: 0, i: 0, j: 0 }))); }
export function heldHeight(land: Land, radiusM: number): (d: Vector3) => number {
  const f = drawnHeight(land, radiusM);
  return d => { const p = f(d); return p ? p.high - p.slack : 0; };
}
export interface Drawn { high: number; slack: number; sampleM: number }
export function drawnHeight(land: Land, radiusM: number): (d: Vector3) => Drawn | null {
  const key = keyOf(land, radiusM);
  return d => {
    const at = finest(key, d); if (!at) return null;
    const { x, y, found: { h, mid, slack, sampleM, side } } = at, a = Math.min(Math.floor(x), side - 2), b = Math.min(Math.floor(y), side - 2), s = x - a, t = y - b, o = b * side + a;
    return { high: mid + (h[o]! * (1 - s) + h[o + 1]! * s) * (1 - t) + (h[o + side]! * (1 - s) + h[o + side + 1]! * s) * t, slack, sampleM };
  };
}
function finest(key: string, d: Vector3): { found: Held; x: number; y: number } | null {
  const all = grounds.get(key), { face, u, v } = faceOf(d); if (!all) return null;
  feet.set(all, d);
  let found: Held | undefined, x = 0, y = 0;
  for (let level = 0; level <= DEEPEST; level++) {
    const n = two(level), X = (u + 1) / 2 * n, Y = (v + 1) / 2 * n, i = Math.min(n - 1, Math.floor(X)), j = Math.min(n - 1, Math.floor(Y)), at = place({ face, level, i, j }), p = all.get(at);
    if (p) { found = p; x = (X - i) * p.cells + p.edge; y = (Y - j) * p.cells + p.edge; }
  }
  return found ? { found, x, y } : null;
}
export function heldSoil(land: Land, radiusM: number, d: Vector3): Soil | null {
  const at = finest(keyOf(land, radiusM), d);
  return at && at.found.soilAt(at.x, at.y);
}
export function soilOf(
  names: Page['names'],
  share: ArrayLike<number>,
  fifth: number,
  water: number,
  list: ReturnType<typeof listOf>,
): Soil {
  if (names[0] === PAINTED) {
    const r = share[0]! / 255, g = share[1]! / 255, b = share[2]! / 255;
    return {
      sent: [r * r, g * g, b * b],
      water: water / 255,
    };
  }
  const w = [0, 1, 2, 3].map(c => share[c]! / 255).concat(fifth / 255);
  const all = w.reduce((a, x) => a + x, 0) || 1;
  return {
    of: names.flatMap((n, c) => w[c]! > 0 && list[n] ? [[list[n]!, w[c]! / all] as const] : []),
    water: water / 255,
  };
}

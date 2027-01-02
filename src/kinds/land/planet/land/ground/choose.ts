import { childTile } from './footprint';
import { texelShare } from './aslant';
import { patchOf, reads, texelKm, type GroundView } from './ask';
import { readsWater } from './water';
import type { Page } from '../page/index';
import { atOnce } from '../../../../../core/workers/steps';
import { faceOf, finestLevel } from '../../../../../core/math/geometry/cube';
import { cross, dot, unit } from '../../../../../makers/land/terrain/noise';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import type { PageName, PageTable } from '../page/table';

export interface Heights { riseKm?(place: ReturnType<typeof patchOf>): { readonly low: number; readonly high: number }; low: Float32Array; high: Float32Array; mid?: Float64Array; reach?: Float64Array; drowned?: number; waterKm?: number; uneven?: boolean; unmadeKm?: number;
  guessKm?(slot: number, below: PageName): number }
export const boundsKm = (p: Pick<Page, 'lowM' | 'highM'>) => ({ low: p.lowM / 1e3 - 1e-6, high: p.highM / 1e3 + 1e-6 });

export interface Read { name: PageName; slot: number; when: number }

interface Chosen { reads: Read[]; texelPx: number; heights: Heights; floorKm: number }
export const chosenPages = new WeakMap<PageTable, Map<number, Chosen>>();

export const UNMADE_KM = -30;
// source: Pope and Fry 1997, the clearest water takes all but a hundredth of blue light on a way of 200 m down and up; what lies deeper is seen as the water over it
const SEEN_KM = 0.1;
export function unseenUnderWater({ waterKm, riseKm }: Pick<Heights, 'waterKm' | 'riseKm'>, views: readonly GroundView[], radiusKm: number) {
  if (waterKm === undefined) return undefined;
  const overKm = views.reduce((least, { eye }) => Math.min(least, Math.hypot(...eye) - radiusKm - (riseKm?.({ mid: unit([...eye]), reach: 0 }).low ?? 0)), waterKm);
  return (placeOf: () => ReturnType<typeof patchOf>, highKm: number) => highKm - (riseKm?.(placeOf()).low ?? 0) < overKm - SEEN_KM;
}

// source: a horizon is that of the lowest ball in sight. The widest pages know the ground by a few places and miss a basin between them, so an eye down in one takes the pages it stands on too
export function lowestKm(table: PageTable, heights: Pick<Heights, 'low'>, ball: number, eyesKm: readonly Vector3[], unmadeKm: number): number {
  let lowest = Infinity;
  for (let face = 0; face < 6; face++) { const slot = table.find({ ball, face, level: 0, i: 0, j: 0 }); lowest = Math.min(lowest, slot < 0 ? unmadeKm : heights.low[slot]!); }
  for (const eye of eyesKm) {
    const { face, u, v } = faceOf(eye);
    for (let level = 1; ; level++) {
      const wide = 2 ** level, cell = (x: number) => Math.min(wide - 1, Math.floor((x + 1) / 2 * wide)), slot = table.find({ ball, face, level, i: cell(u), j: cell(v) });
      if (slot < 0) break;
      lowest = Math.min(lowest, heights.low[slot]!);
    }
  }
  return lowest;
}

const levelOf = (table: PageTable, slot: number) => table.names[3 * slot]! >>> 11 & 31;
// source: OURS, so many pages are looked at in about a tenth of a millisecond, and then the worker of the pictures may be asked for something else
const PAGES_A_TURN = 64;
export const choose = (...asked: Parameters<typeof choosing>): Read[] => atOnce(choosing(...asked));
export function* choosing(table: PageTable, heights: Heights, ball: number, radiusKm: number, views: readonly GroundView[], texelPx: number, most: number, finest = finestLevel(radiusKm * 1e3), enough = Infinity): Generator<void, Read[]> {
  const sunk = unseenUnderWater(heights, views, radiusKm);
  const out: Read[] = [], width = texelKm(radiusKm);
  const floor = lowestKm(table, heights, ball, views.map(view => view.eye), heights.unmadeKm ?? (radiusKm > -UNMADE_KM ? UNMADE_KM : -0.95 * radiusKm));
  let row: (Read & { from: number })[] = Array.from({ length: 6 }, (_, face) => { const name = { ball, face, level: 0, i: 0, j: 0 }, slot = table.find(name); return { name, slot, from: slot, when: 0 }; });
  while (row.length && out.length < 4 * table.capacity) {
    const next: typeof row = [];
    for (const { name, slot, from, when } of row) {
      out.push({ name, slot, when });
      if (out.length > enough) return out;
      if (out.length % PAGES_A_TURN === 0) yield;
      const { face, level, i, j } = name;
      if (from < 0 || level >= finest) continue;
      const m = 3 * slot, place = slot >= 0 && heights.mid && heights.reach ? { mid: [heights.mid[m]!, heights.mid[m + 1]!, heights.mid[m + 2]!] as Vector3, reach: heights.reach[slot]! } : patchOf(radiusKm, face, level, i, j);
      let low = heights.low[from]!, high = heights.high[from]!, unsureKm = 0;
      if (slot < 0 && heights.guessKm) {
        // source: relief left below a level halves with it, as slopes stay alike (Mandelbrot 1983)
        unsureKm = (high - low) / 2 ** (level - levelOf(table, from));
        low = high = heights.guessKm(from, name);
      }
      const water = heights.waterKm, rise = water !== undefined ? heights.riseKm?.(place) : undefined;
      const lowSea = water! + (rise?.low ?? 0), highSea = water! + (rise?.high ?? 0), over = water !== undefined && low < highSea ? { ...place, low: lowSea, high: highSea } : undefined;
      const patch = over && sunk!(() => place, high) ? undefined : { ...place, low, high }, voxel = width(level + 1);
      if (heights.drowned !== undefined && level > 3 && (high < heights.drowned || level > levelOf(table, from) + 1)) continue;
      const first = views.findIndex((v, n) => n >= when && (patch && reads(v, radiusKm, floor, texelPx, patch, voxel * texelShare(v, radiusKm, patch, unsureKm), heights.uneven, unsureKm)
        || over && readsWater(v, radiusKm, floor, texelPx, over, width(level), heights.uneven)));
      if (first < 0) continue;
      for (let q = 0; q < 4; q++) { const child = { ball, ...childTile(name, q) }, s = table.find(child); next.push({ name: child, slot: s, from: s < 0 ? from : s, when: first }); }
    }
    row = next;
  }
  const whole = most < 6 ? most : most - (most - 6) % 4;
  const chosen = out.length <= most ? out : out.sort((a, b) => a.when - b.when || a.name.level - b.name.level).slice(0, whole);
  if (Number.isFinite(most)) {
    if (!chosenPages.has(table)) chosenPages.set(table, new Map());
    chosenPages.get(table)!.set(ball, { reads: chosen, texelPx, heights, floorKm: radiusKm + floor });
  }
  return chosen;
}

const mixed = (a: Vector3, b: Vector3, k: number) => a.map((x, i) => x + (x - b[i]!) * k) as Vector3;
export function onward(now: GroundView, before: GroundView, dt: number, seconds: number, groundKm: number): GroundView {
  const k = Math.min(seconds / dt, 1e4), far = Math.hypot(...now.eye), was = Math.hypot(...before.eye), n = unit(now.eye), m = unit(before.eye);
  const h = Math.max(far - groundKm, 1e-6), h0 = Math.max(was - groundKm, 1e-6), up = h * Math.exp(Math.min(Math.max(k * Math.log(h / h0), -4), 1));
  const turned = Math.hypot(...n.map((x, i) => x - m[i]!)) * k, at = unit(mixed(n, m, turned > 1 ? k / turned : k)).map(x => x * (groundKm + up)) as Vector3;
  const spin = Math.max(...now.axes.map((a, q) => Math.hypot(...a.map((x, i) => x - before.axes[q]![i]!)))) * k, s = spin > 1 ? k / spin : k;
  const back = unit(mixed(now.axes[2], before.axes[2], s)), r = mixed(now.axes[0], before.axes[0], s), right = unit(r.map((x, i) => x - back[i]! * dot(r, back)) as Vector3);
  return { ...now, eye: at, axes: [right, cross(back, right), back] };
}

/**
 * The pages a picture reads, coarse ones first, each after its coarser one. A stand-in for the scene's tree, which already walks the
 * same six roots by the same rule (`reads` as VtContent.reads, scratch/planet-u1): it keeps nothing, so it can go when the tree asks.
 */
import { patchOf, reads, texelKm, type GroundView } from './ask';
import type { Page } from '../page/index';
import { finestLevel } from '../../../../core/math/cube';
import { cross, dot, unit } from '../../../../makers/land/noise';
import type { V3 } from '../../../../core/light/sunlight';
import type { PageName, PageTable } from '../page/table';

/** Heights of the pages here, km over the ball's radius: by slot. And, where kept, their places (ask.ts patchOf). */
export interface Heights { low: Float32Array; high: Float32Array; mid?: Float64Array; reach?: Float64Array; /** Ground all of which lies lower than this is under a sea too deep to see through: no finer pages. */ drowned?: number; uneven?: boolean; unmadeKm?: number }
export const boundsKm = (p: Pick<Page, 'lowM' | 'highM'>) => ({ low: p.lowM / 1e3 - 1e-6, high: p.highM / 1e3 + 1e-6 });

/** A page that is read, its slot or -1, and the first of the views that reads it. */
export interface Read { name: PageName; slot: number; when: number }

interface Chosen { reads: Read[]; texelPx: number; heights: Heights; floorKm: number }
export const chosenPages = new WeakMap<PageTable, Map<number, Chosen>>();

/** How low a face may lie while its page is not made: deeper than any ground (relief.ts BOTTOM_M). */
export const UNMADE_KM = -30;

const levelOf = (table: PageTable, slot: number) => table.names[3 * slot]! >>> 11 & 31;
/** `views`: the picture, then what is likely seen after it. At most `most` pages, the four finer ones of a page all or none: what is seen last goes first, and of that the finest. */
export function choose(table: PageTable, heights: Heights, ball: number, radiusKm: number, views: readonly GroundView[], texelPx: number, most: number, finest = finestLevel(radiusKm * 1e3), enough = Infinity): Read[] {
  const out: Read[] = [], width = texelKm(radiusKm);
  let floor = Infinity;
  const unmade = heights.unmadeKm ?? (radiusKm > -UNMADE_KM ? UNMADE_KM : -0.95 * radiusKm);
  for (let face = 0; face < 6; face++) { const s = table.find({ ball, face, level: 0, i: 0, j: 0 }); floor = Math.min(floor, s < 0 ? unmade : heights.low[s]!); }
  let row: (Read & { from: number })[] = Array.from({ length: 6 }, (_, face) => { const name = { ball, face, level: 0, i: 0, j: 0 }, slot = table.find(name); return { name, slot, from: slot, when: 0 }; });
  while (row.length && out.length < 4 * table.capacity) {
    const next: typeof row = [];
    for (const { name, slot, from, when } of row) {
      out.push({ name, slot, when });
      if (out.length > enough) return out;
      const { face, level, i, j } = name;
      // A page not made yet is as high and low as the nearest coarser one that is.
      if (from < 0 || level >= finest) continue;
      const m = 3 * slot, place = slot >= 0 && heights.mid && heights.reach ? { mid: [heights.mid[m]!, heights.mid[m + 1]!, heights.mid[m + 2]!] as V3, reach: heights.reach[slot]! } : patchOf(radiusKm, face, level, i, j);
      const patch = { ...place, low: heights.low[from]!, high: heights.high[from]! }, voxel = width(level + 1);
      // Whether it lies under the sea is known once it is made: until then not far past what is.
      if (heights.drowned !== undefined && level > 3 && (patch.high < heights.drowned || level > levelOf(table, from) + 1)) continue;
      const first = views.findIndex((v, n) => n >= when && reads(v, radiusKm, floor, texelPx, patch, voxel, heights.uneven));
      if (first < 0) continue;
      for (let q = 0; q < 4; q++) { const child = { ball, face, level: level + 1, i: 2 * i + (q & 1), j: 2 * j + (q >> 1) }, s = table.find(child); next.push({ name: child, slot: s, from: s < 0 ? from : s, when: first }); }
    }
    row = next;
  }
  // A coarser page is never seen later than its finer ones, so none loses it here.
  const whole = most < 6 ? most : most - (most - 6) % 4;
  const chosen = out.length <= most ? out : out.sort((a, b) => a.when - b.when || a.name.level - b.name.level).slice(0, whole);
  if (Number.isFinite(most)) {
    if (!chosenPages.has(table)) chosenPages.set(table, new Map());
    chosenPages.get(table)!.set(ball, { reads: chosen, texelPx, heights, floorKm: radiusKm + floor });
  }
  return chosen;
}

const mixed = (a: V3, b: V3, k: number) => a.map((x, i) => x + (x - b[i]!) * k) as V3;
/**
 * Where the camera is likely to look from `seconds` later, from this frame and the one `dt` before it. Heights over the ground go on by the
 * same ratio, as a pilot flies who slows towards the ground; the way along it and the turn of the camera go on evenly.
 */
export function onward(now: GroundView, before: GroundView, dt: number, seconds: number, groundKm: number): GroundView {
  const k = Math.min(seconds / dt, 1e4), far = Math.hypot(...now.eye), was = Math.hypot(...before.eye), n = unit(now.eye), m = unit(before.eye);
  const h = Math.max(far - groundKm, 1e-6), h0 = Math.max(was - groundKm, 1e-6), up = h * Math.exp(Math.min(Math.max(k * Math.log(h / h0), -4), 1));
  const turned = Math.hypot(...n.map((x, i) => x - m[i]!)) * k, at = unit(mixed(n, m, turned > 1 ? k / turned : k)).map(x => x * (groundKm + up)) as V3;
  const spin = Math.max(...now.axes.map((a, q) => Math.hypot(...a.map((x, i) => x - before.axes[q]![i]!)))) * k, s = spin > 1 ? k / spin : k;
  const back = unit(mixed(now.axes[2], before.axes[2], s)), r = mixed(now.axes[0], before.axes[0], s), right = unit(r.map((x, i) => x - back[i]! * dot(r, back)) as V3);
  return { ...now, eye: at, axes: [right, cross(back, right), back] };
}

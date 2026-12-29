/**
 * The pages a picture reads, coarse ones first, each after its coarser one. A stand-in for the scene's tree, which already walks the
 * same six roots by the same rule (`reads` as VtContent.reads, scratch/planet-u1): it keeps nothing, so it can go when the tree asks.
 */
import { patchOf, reads, texelKm, type GroundView } from './ask';
import type { Page } from './page';
import { DEEPEST, finestLevel, neighboursOf } from './cube';
import { cross, dot, unit } from './noise';
import type { V3 } from '../light';
import type { PageName, PageTable } from './table';

/** Heights of the pages here, km over the ball's radius: by slot. And, where kept, their places (ask.ts patchOf). */
export interface Heights { low: Float32Array; high: Float32Array; mid?: Float64Array; reach?: Float64Array; /** Ground all of which lies lower than this is under a sea too deep to see through: no finer pages. */ drowned?: number }
export const boundsKm = (p: Pick<Page, 'lowM' | 'highM'>) => ({ low: p.lowM / 1e3 - 1e-6, high: p.highM / 1e3 + 1e-6 });

/** A page that is read, its slot or -1, and the first of the views that reads it. */
export interface Read { name: PageName; slot: number; when: number; balance?: boolean }

const levelOf = (table: PageTable, slot: number) => table.names[3 * slot]! >>> 11 & 31;
// At level 25 the key is below 6 * 2^50 < 2^53.
const keyAt = (level: number, face: number, i: number, j: number) => { const n = 2 ** level; return (face * n + j) * n + i; };
type Split = { name: PageName; when: number; children?: Read[] };

export function choose(table: PageTable, heights: Heights, ball: number, radiusKm: number, views: readonly GroundView[], texelPx: number, most: number, finest = finestLevel(radiusKm * 1e3), enough = Infinity): Read[] {
  if (most < 6) return [];
  const width = texelKm(radiusKm), cap = Math.min(finest, DEEPEST);
  const splits = Array.from({ length: cap }, () => new Map<number, Split>());
  const read = (name: PageName, when: number): Read => ({ name, when, slot: table.find(name) });
  const children = ({ face, level, i, j }: PageName, when: number) => [0, 1, 2, 3].map(q =>
    read({ ball, face, level: level + 1, i: 2 * i + (q & 1), j: 2 * j + (q >> 1) }, when));
  const out = Array.from({ length: 6 }, (_, face) => read({ ball, face, level: 0, i: 0, j: 0 }, 0));
  const floor = Math.min(...out.map(r => r.slot < 0 ? -30 : heights.low[r.slot]!));
  let row = out.map(r => ({ ...r, from: r.slot })), count = 6;
  while (row.length && count < Math.min(4 * table.capacity, enough + 1)) {
    const next: typeof row = [];
    for (const { name, slot, from, when } of row) {
      const { face, level, i, j } = name;
      // A page not made yet is as high and low as the nearest coarser one that is.
      if (from < 0 || level >= cap) continue;
      const m = 3 * slot, place = slot >= 0 && heights.mid && heights.reach ? { mid: [heights.mid[m]!, heights.mid[m + 1]!, heights.mid[m + 2]!] as V3, reach: heights.reach[slot]! } : patchOf(radiusKm, face, level, i, j);
      const patch = { ...place, low: heights.low[from]!, high: heights.high[from]! }, voxel = width(level + 1);
      // Whether it lies under the sea is known once it is made: until then not far past what is.
      if (heights.drowned !== undefined && level > 3 && (patch.high < heights.drowned || level > levelOf(table, from) + 1)) continue;
      const first = views.findIndex((v, n) => n >= when && reads(v, radiusKm, floor, texelPx, patch, voxel));
      if (first < 0) continue;
      const kids = children(name, first);
      splits[level]!.set(keyAt(level, face, i, j), { name, when: first, children: kids });
      for (const child of kids) next.push({ ...child, from: child.slot < 0 ? from : child.slot });
      count += 4;
      if (count > enough) break;
    }
    row = next;
  }
  // A split at L needs each adjacent page at L, hence its neighbour's parent split at L - 1 no later.
  for (let l = cap - 1; l > 0; l--) {
    const above = splits[l - 1]!;
    for (const { name, when } of splits[l]!.values()) {
      for (const nb of neighboursOf(name.face, l, name.i, name.j)) {
        const face = nb.face, i = nb.i >> 1, j = nb.j >> 1, key = keyAt(l - 1, face, i, j), prior = above.get(key);
        if (!prior) above.set(key, { name: { ball, face, level: l - 1, i, j }, when });
        else prior.when = Math.min(prior.when, when);
      }
    }
  }
  for (let when = 0; when < views.length; when++) for (const group of splits) {
    for (const split of group.values()) {
      if (split.when !== when) continue;
      if (out.length + 4 > most || out.length > enough) return out;
      for (const child of split.children ?? children(split.name, when)) {
        if (!split.children || child.when > when) child.balance = true;
        child.when = when;
        out.push(child);
      }
    }
  }
  return out;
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

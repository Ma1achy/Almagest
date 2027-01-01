import { DETAIL_STEP, sphereInView } from '../../run/level/choose';
import type { Seen } from '../../run/things/items';
import type { PieceGroup } from '../../../makers/shared/records/things';
import { NEAR_M } from '../debug-picture/view';

type Vec3 = readonly [number, number, number];
export interface CopyRung { readonly slot: number; readonly distM: number; readonly seen: number; readonly reachM: number }

// source: OURS, the height at which an eye passes a post is told in steps of this
const POST_STEP_M = 4;
export const eyeHighM = ({ at, axes: [, , z], entry: { item: { size = 1 } } }: Seen): number => Math.round(-(at[0] * z[0] + at[1] * z[1] + at[2] * z[2]) / size / POST_STEP_M) * POST_STEP_M;
export function levelBall(group: PieceGroup, eyeM: number): Pick<PieceGroup, 'at' | 'reachM'> {
  const { postM, reachM, at } = group;
  return postM === undefined ? group : { at: [at[0], at[1], Math.min(Math.max(eyeM, at[2]), at[2] + reachM)], reachM: postM + POST_STEP_M / 2 };
}

const STEP = Math.log(DETAIL_STEP);

function boxInView(middle: Vec3, axes: Seen['axes'], half: Vec3, size: number, { width, height }: { readonly width: number; readonly height: number }, focalPx: number): boolean {
  const sides: readonly ((p: Vec3) => number)[] = [([, , z]) => z, ([x, , z]) => x * focalPx + z * width / 2, ([x, , z]) => z * width / 2 - x * focalPx,
    ([, y, z]) => y * focalPx + z * height / 2, ([, y, z]) => z * height / 2 - y * focalPx];
  const corners = Array.from({ length: 8 }, (_, n) => [0, 1, 2].map(k => middle[k]! + axes.reduce((sum, axis, i) => sum + (n >> i & 1 ? 1 : -1) * half[i]! * size * axis[k]!, 0)) as [number, number, number]);
  return sides.every(outside => corners.some(corner => outside(corner) <= 0));
}

const fromBox = (middle: Vec3, axes: Seen['axes'], half: Vec3, size: number): number =>
  Math.hypot(...axes.map((axis, i) => Math.max(0, Math.abs(middle[0]! * axis[0] + middle[1]! * axis[1] + middle[2]! * axis[2]) - half[i]! * size)));

export function copyRungs(s: Seen, camera: { readonly width: number; readonly height: number }, focalPx: number): CopyRung[] {
  const { at, axes, entry: { item: { groups, size = 1 } } } = s, rungs = new Map<number, { slot: number; distM: number; seen: number; reachM: number }>();
  const from = (own: readonly [number, number, number]) => [0, 1, 2].map(k => at[k]! + size * (own[0] * axes[0][k]! + own[1] * axes[1][k]! + own[2] * axes[2][k]!)) as [number, number, number];
  for (const group of groups ?? []) {
    const { at: own, reachM, count, mesh: slot = 0 } = group;
    if (!count) continue;
    const reach = reachM * size, middle = from(own), near = levelBall(group, eyeHighM(s));
    const awayM = group.half ? fromBox(middle, axes, group.half, size) : Math.hypot(...near === group ? middle : from(near.at)) - near.reachM * size;
    const distM = Math.max(NEAR_M, awayM), step = Math.floor(Math.log(distM / NEAR_M) / STEP), key = step * 64 + slot;
    let rung = rungs.get(key);
    if (!rung) rungs.set(key, rung = { slot, distM, seen: 0, reachM: 0 });
    rung.distM = Math.min(rung.distM, distM);
    rung.reachM = Math.max(rung.reachM, reach);
    if (sphereInView(middle, reach, camera, focalPx) && (!group.half || boxInView(middle, axes, group.half, size, camera, focalPx))) rung.seen += count;
  }
  return [...rungs.values()];
}

export const aloneM = (heightM: number, reachM: number): number => Math.min(Math.max(heightM, 0.02), reachM);
const standsAlone = ({ entry: { kind, item } }: Seen): boolean => !!item.pieces && kind.piece?.row.fixed.at === 'vec3f' && !kind.levels[0]?.whole;
// source: OURS, of a group far off for its size a few copies tell how far all stand; of one about the eye each is looked at, up to the second number
const FEW_COPIES = 24, MANY_COPIES = 256, NEAR_REACHES = 4;
// source: R2 and golden ratio sequences, M. Roberts (2018), extremelearning.com.au/unreasonable-effectiveness-of-quasirandom-sequences
const GOLDEN = 0.6180339887498949;
export function copiesByDistance(s: Seen, camera: { readonly width: number; readonly height: number }, focalPx: number): readonly CopyRung[] | undefined {
  if (!standsAlone(s) || s.entry.item.pieces!.length < 2) return undefined;
  const { at, axes, entry: { kind, reachM: wholeM, item } } = s, { size = 1, pieces } = item, rungs = new Map<number, { slot: number; distM: number; seen: number; reachM: number }>();
  const from = (own: Vec3) => [0, 1, 2].map(k => at[k]! + size * (own[0] * axes[0][k]! + own[1] * axes[1][k]! + own[2] * axes[2][k]!)) as [number, number, number];
  let first = 0;
  for (const { at: own, reachM, count, mesh: slot = 0 } of item.groups ?? [{ at: [0, 0, 0] as const, reachM: wholeM / size, count: pieces!.length }]) {
    const start = first, reach = reachM * size, middle = from(own);
    first += count;
    if (!count || !sphereInView(middle, reach, camera, focalPx)) continue;
    const asked = Math.min(count, Math.hypot(...middle) < NEAR_REACHES * reach ? MANY_COPIES : FEW_COPIES);
    for (let n = 0; n < asked; n++) {
      const piece = pieces![start + (asked === count ? n : Math.floor((start + n + 0.5) * GOLDEN % 1 * count))]!, spot = from(count > 1 ? kind.piece!.values(piece).at as Vec3 : own);
      const radiusM = count > 1 ? aloneM(kind.heightM?.(item.data, piece) ?? reach, reach) : reach;
      if (!sphereInView(spot, radiusM, camera, focalPx)) continue;
      const distM = Math.max(NEAR_M, Math.hypot(...spot) - radiusM), step = Math.floor(2 * Math.log(distM / NEAR_M) / STEP), key = step * 64 + slot, share = count / asked, rung = rungs.get(key);
      if (!rung) { rungs.set(key, { slot, distM, seen: share, reachM: radiusM }); continue; }
      const seen = rung.seen + share;
      rung.distM += (distM - rung.distM) * share / seen;
      rung.reachM += (radiusM - rung.reachM) * share / seen;
      rung.seen = seen;
    }
  }
  return [...rungs.values()];
}
export interface Beside { readonly besideM: number; readonly turns: number }
const ALL: Beside = { besideM: Infinity, turns: 1 };
// source: OURS, plants a little beside the picture are there already when an eye turns, and the nearest give shade into it: as many of both as there is room for
export const BESIDE: readonly Beside[] = [ALL, ...[60, 40, 26, 17, 11, 7].map(besideM => ({ besideM, turns: 1.3 })), { besideM: 4, turns: 1.15 }, { besideM: 2, turns: 1 }];
export interface Kept { readonly count: number; readonly share: number }
// source: crowds/thin.wgsl, the share of small things that a device keeps, here told for the nearest and largest of a group, so that what is left out here is what a device would leave out
export function keptOf(s: Seen, { camera: { width, height }, focalPx }: { readonly camera: { readonly width: number; readonly height: number }; readonly focalPx: number }, leastPx: number, { besideM, turns }: Beside = ALL): Kept[] {
  const { at, axes, entry: { kind, item: { data, pieces, groups, size = 1 } } } = s;
  const tallM = standsAlone(s) ? kind.heightM?.(data) : undefined;
  const aside = focalPx / Math.hypot(focalPx, width / 2, height / 2);
  return (groups ?? [{ count: pieces?.length ?? 1, at: [0, 0, 0] as const, reachM: s.entry.reachM / size }]).map(({ count, at: own, reachM }) => {
    if (tallM === undefined || count < 2) return { count, share: 1 };
    const middle = [0, 1, 2].map(k => at[k]! + size * (own[0] * axes[0][k]! + own[1] * axes[1][k]! + own[2] * axes[2][k]!)) as [number, number, number];
    if (Math.hypot(...middle) - reachM * size > besideM && !sphereInView(middle, reachM * size, { width: turns * width, height: turns * height }, focalPx)) return { count, share: 0 };
    const depthM = Math.max(NEAR_M, aside * (Math.hypot(...middle) - 2 * reachM * size)), px = 2 * aloneM(tallM, reachM * size) / depthM * focalPx;
    return { count, share: px >= leastPx ? 1 : Math.min(1, DETAIL_STEP ** Math.ceil(2 * Math.log(px / leastPx) / STEP)) };
  });
}

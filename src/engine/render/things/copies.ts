import { DETAIL_STEP, sphereInView } from '../../run/level/choose';
import type { Seen } from '../../run/things/items';
import type { PieceGroup } from '../../../makers/shared/records/things';
import { NEAR_M } from '../debug-picture/view';

type Vec3 = readonly [number, number, number];
/** Copies of one thing that stand about as far from the eye as each other. */
export interface CopyRung { readonly slot: number; readonly distM: number; readonly seen: number; readonly reachM: number; readonly midM: number; readonly many: boolean }

// source: OURS, the height at which an eye passes a post is told in steps of this
const POST_STEP_M = 4;
/** How high the eye stands along the item's own axis, in steps. */
export const eyeHighM = ({ at, axes: [, , z], entry: { item: { size = 1 } } }: Seen): number => Math.round(-(at[0] * z[0] + at[1] * z[1] + at[2] * z[2]) / size / POST_STEP_M) * POST_STEP_M;
/** The ball by whose distance a group's level is chosen: its own, or for a post the piece of it beside the eye. */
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
  const { at, axes, entry: { item: { groups, size = 1 } } } = s, rungs = new Map<number, { slot: number; distM: number; seen: number; reachM: number; midM: number; many: boolean }>();
  const from = (own: readonly [number, number, number]) => [0, 1, 2].map(k => at[k]! + size * (own[0] * axes[0][k]! + own[1] * axes[1][k]! + own[2] * axes[2][k]!)) as [number, number, number];
  for (const group of groups ?? []) {
    const { at: own, reachM, count, mesh: slot = 0 } = group;
    if (!count) continue;
    const reach = reachM * size, middle = from(own), near = levelBall(group, eyeHighM(s));
    const awayM = group.half ? fromBox(middle, axes, group.half, size) : Math.hypot(...near === group ? middle : from(near.at)) - near.reachM * size;
    const distM = Math.max(NEAR_M, awayM), step = Math.floor(Math.log(distM / NEAR_M) / STEP), key = step * 64 + slot;
    let rung = rungs.get(key);
    if (!rung) rungs.set(key, rung = { slot, distM, seen: 0, reachM: 0, midM: 0, many: false });
    rung.distM = Math.min(rung.distM, distM);
    rung.reachM = Math.max(rung.reachM, reach);
    if (sphereInView(middle, reach, camera, focalPx) && (!group.half || boxInView(middle, axes, group.half, size, camera, focalPx))) {
      rung.midM = (rung.midM * rung.seen + Math.hypot(...middle) * count) / (rung.seen + count);
      rung.seen += count;
      rung.many ||= count > 1;
    }
  }
  return [...rungs.values()];
}

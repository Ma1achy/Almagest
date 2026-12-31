import { DETAIL_STEP, sphereInView } from '../../run/level/choose';
import type { Seen } from '../../run/things/items';
import type { PieceGroup } from '../../../makers/shared/records/things';
import { NEAR_M } from '../debug-picture/view';

/** Copies of one thing that stand about as far from the eye as each other. */
export interface CopyRung { readonly slot: number; readonly distM: number; readonly seen: number; readonly reachM: number }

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

export function copyRungs(s: Seen, camera: { readonly width: number; readonly height: number }, focalPx: number): CopyRung[] {
  const { at, axes, entry: { item: { groups, size = 1 } } } = s, rungs = new Map<number, { slot: number; distM: number; seen: number; reachM: number }>();
  const from = (own: readonly [number, number, number]) => [0, 1, 2].map(k => at[k]! + size * (own[0] * axes[0][k]! + own[1] * axes[1][k]! + own[2] * axes[2][k]!)) as [number, number, number];
  for (const group of groups ?? []) {
    const { at: own, reachM, count, mesh: slot = 0 } = group;
    if (!count) continue;
    const reach = reachM * size, middle = from(own), near = levelBall(group, eyeHighM(s));
    const distM = Math.max(NEAR_M, Math.hypot(...near === group ? middle : from(near.at)) - near.reachM * size), step = Math.floor(Math.log(distM / NEAR_M) / STEP), key = step * 64 + slot;
    let rung = rungs.get(key);
    if (!rung) rungs.set(key, rung = { slot, distM, seen: 0, reachM: 0 });
    rung.distM = Math.min(rung.distM, distM);
    rung.reachM = Math.max(rung.reachM, reach);
    if (sphereInView(middle, reach, camera, focalPx)) rung.seen += count;
  }
  return [...rungs.values()];
}

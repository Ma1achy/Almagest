import { DETAIL_STEP, sphereInView } from '../../run/level/choose';
import type { Seen } from '../../run/things/items';
import { NEAR_M } from '../debug-picture/view';

/** Copies of one thing that stand about as far from the eye as each other. */
export interface CopyRung { readonly slot: number; readonly distM: number; readonly seen: number; readonly reachM: number; readonly midM: number; readonly many: boolean }

const STEP = Math.log(DETAIL_STEP);

export function copyRungs(s: Seen, camera: { readonly width: number; readonly height: number }, focalPx: number): CopyRung[] {
  const { at, axes, entry: { item: { groups, size = 1 } } } = s, rungs = new Map<number, { slot: number; distM: number; seen: number; reachM: number; midM: number; many: boolean }>();
  for (const { at: own, reachM, count, mesh: slot = 0 } of groups ?? []) {
    if (!count) continue;
    const reach = reachM * size, middle = [0, 1, 2].map(k => at[k]! + size * (own[0] * axes[0][k]! + own[1] * axes[1][k]! + own[2] * axes[2][k]!)) as [number, number, number];
    const distM = Math.max(NEAR_M, Math.hypot(...middle) - reach), step = Math.floor(Math.log(distM / NEAR_M) / STEP), key = step * 64 + slot;
    let rung = rungs.get(key);
    if (!rung) rungs.set(key, rung = { slot, distM, seen: 0, reachM: 0, midM: 0, many: false });
    rung.distM = Math.min(rung.distM, distM);
    rung.reachM = Math.max(rung.reachM, reach);
    rung.many ||= count > 1;
    if (!sphereInView(middle, reach, camera, focalPx)) continue;
    rung.midM = (rung.midM * rung.seen + Math.hypot(...middle) * count) / (rung.seen + count);
    rung.seen += count;
  }
  return [...rungs.values()];
}

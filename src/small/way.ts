/** Where the eye stands on the way inward, and the one flight from a galaxy to an atom. Places in metres on the thing's sheet (thing.ts). */
import { aimAt, LADDERS, type Ladder, type ThingId } from './ladder';

type V3 = [number, number, number];
/** `rows`: the picture's right, its down and the way back, on the sheet's axes. */
export interface SheetPose { at: V3; rows: [V3, V3, V3] }
/** How far off a view is `field` wide: `half`, tangent of half the picture's width. */
export const wayOff = (field: number, half: number): number => field / 2 / half;
/** The eye that sees the old picture of this width: over the way's middle, turned and leant as that picture was. `off`: the middle moved aside, in widths. */
export function poseAt(l: Ladder, field: number, half: number, off: readonly [number, number] = [0, 0]): SheetPose {
  const a = aimAt(l, field), c = Math.cos(a.turn), s = Math.sin(a.turn), n = Math.sin(a.lean), k = Math.cos(a.lean), far = wayOff(field, half);
  // Leant: the eye stands below the upright, and may look at a place under the sheet, as the old eye did in the cell (8 of 130 nm).
  const deep = a.lean && l.sunk ? l.sunk * field * Math.min(1, a.lean / 0.27) : 0, right: V3 = [c, s, 0], back: V3 = [s * n, -c * n, k], down: V3 = [s * k, -c * k, -n];
  return { at: [a.x + off[0] * field + back[0] * far, a.y + off[1] * field + back[1] * far, back[2] * far - deep], rows: [right, down, back] };
}
/** Seconds of flight for each power of ten of distance. */
const DECADE_S = 1.1;
const ease = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * x * (10 - 15 * x + 6 * x * x); }, unit = (v: readonly number[]): V3 => { const l = Math.hypot(v[0]!, v[1]!, v[2]!); return [v[0]! / l, v[1]! / l, v[2]! / l]; };
/**
 * From any pose to a view of the thing, `to` wide: the distance shrinks by equal ratios and the way's middle comes into the middle of the picture. The direction goes over to `over`,
 * from where the ground is clear, before the eye is among the worlds, and to the sheet's front over the last ten kilometres.
 */
export function wayIn(from: SheetPose, id: ThingId, to: number, half: number, over: V3 = [0, 0, 1]): { seconds: number; at(u: number): SheetPose } {
  const l = LADDERS[id], far = Math.hypot(...from.at), near = wayOff(to, half), dir = unit(from.at), high = unit(over), steps = Math.log10(far / near), mix = (a: readonly number[], b: readonly number[], t: number) => [0, 1, 2].map(i => a[i]! * (1 - t) + b[i]! * t);
  return { seconds: Math.max(4, DECADE_S * Math.abs(steps)), at(u) {
    if (u <= 0) return from;
    // Slow at both ends only (clip.py, frames).
    const v = Math.min(1, u), s = v * v * (3 - 2 * v) * 0.25 + v * 0.75, d = far * (near / far) ** s, field = 2 * d * half, end = poseAt(l, field, half), aim = aimAt(l, field), L = Math.log10(d), F = Math.log10(far);
    const front = ease((4 - L) / 3), turn = Math.max(ease(v / 0.12), front);
    if (front >= 1 && turn >= 1) return end;
    const back = unit(mix(mix(dir, high, F > 8.5 ? ease((F - L) / (F - 8)) : ease(v / 0.3)), end.rows[2], front)), look = unit(mix(from.rows[2], back, turn)), lean = mix(from.rows[1], end.rows[1], turn), along = lean[0]! * look[0] + lean[1]! * look[1] + lean[2]! * look[2], down = unit(lean.map((x, i) => x - along * look[i]!));
    // The sheet's axes are right-handed, a picture's right, down and back are not.
    return { at: [aim.x + back[0] * d, aim.y + back[1] * d, back[2] * d], rows: [[look[1] * down[2] - look[2] * down[1], look[2] * down[0] - look[0] * down[2], look[0] * down[1] - look[1] * down[0]], down, look] };
  } };
}

/**
 * Joints: how the parts of a thing lie now, worked out from its record and the clock (Kind.joints), eight words each, in the pool behind its row. The shader has
 * `joint`, `jointed` and `skinned` (kind.wgsl); the same here, for whoever must know where a part is.
 */
import type { V3 } from '../../core/matter/types';

/** Turn (a quaternion, 4), then the way moved, m (3), then a factor on its size. */
export const JOINT_WORDS = 8;
export interface Joints<R, T> {
  count(r: R): number;
  /** Fills `out`, count(r) times 8 numbers: from a thing's place at rest, on its own axes, to where it is at that moment. Of the record and the moment alone. */
  at(r: R, t: T, out: Float32Array): void;
}
/** `turn` about `pivot`, then moved by `by`: the numbers of a joint. */
export function setJoint(out: Float32Array, i: number, turn: readonly [number, number, number, number], pivot: V3 = [0, 0, 0], by: V3 = [0, 0, 0], size = 1): void {
  const p = turned(pivot, turn), o = i * JOINT_WORDS;
  out.set(turn, o); for (let k = 0; k < 3; k++) out[o + 4 + k] = pivot[k]! + by[k]! - size * p[k]!; out[o + 7] = size;
}
export function turned(v: V3, [x, y, z, w]: readonly [number, number, number, number]): V3 {
  const a = 2 * (y * v[2] - z * v[1]), b = 2 * (z * v[0] - x * v[2]), c = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * a + y * c - z * b, v[1] + w * b + z * a - x * c, v[2] + w * c + x * b - y * a];
}
/** Where a place on part `i` is. Twin of `jointed`. */
export function jointed(out: Float32Array, i: number, p: V3): V3 {
  const o = i * JOINT_WORDS, q = turned(p, [out[o]!, out[o + 1]!, out[o + 2]!, out[o + 3]!]), s = out[o + 7]!;
  return [out[o + 4]! + s * q[0], out[o + 5]! + s * q[1], out[o + 6]! + s * q[2]];
}

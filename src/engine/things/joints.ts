import type { Vector3 } from '../../core/matter/types';

/** Turn (a quaternion, 4), then the way moved, m (3), then a factor on its size. */
export const JOINT_WORDS = 8;
export interface Joints<R, T> {
  count(r: R): number;
  at(r: R, t: T, out: Float32Array): void;
}
export function setJoint(out: Float32Array, i: number, turn: readonly [number, number, number, number], pivot: Vector3 = [0, 0, 0], by: Vector3 = [0, 0, 0], size = 1): void {
  const p = turned(pivot, turn), o = i * JOINT_WORDS;
  out.set(turn, o); for (let k = 0; k < 3; k++) out[o + 4 + k] = pivot[k]! + by[k]! - size * p[k]!; out[o + 7] = size;
}
export function turned(v: Vector3, [x, y, z, w]: readonly [number, number, number, number]): Vector3 {
  const a = 2 * (y * v[2] - z * v[1]), b = 2 * (z * v[0] - x * v[2]), c = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * a + y * c - z * b, v[1] + w * b + z * a - x * c, v[2] + w * c + x * b - y * a];
}

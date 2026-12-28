import { each } from '../../../core/math/geometry/components';
import type { Vector3 } from '../../../core/physics/matter/types';

export interface Eye {
  at: Vector3;
  altKm: number;
  axes: readonly [Vector3, Vector3, Vector3];
  focalPx: number;
  width: number;
  height: number;
  star: Vector3;
  shares: readonly (readonly number[])[] }
export function carried(was: Eye, now: Eye, radiusKm: number): { axes: Vector3[]; moved: Vector3 } {
  const on = (v: readonly number[]) => each(i => {
    const a = now.axes[i]!;
    return a[0] * v[0]! + a[1] * v[1]! + a[2] * v[2]!;
  }), place = (e: Eye) => e.at.map(x => x * (radiusKm + e.altKm)), a = place(was), b = place(now);
  return { axes: was.axes.map(on), moved: on(a.map((x, i) => x - b[i]!)) };
}

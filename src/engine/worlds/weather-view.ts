import type { V3 } from '../../core/matter/types';

export interface Eye { at: V3; altKm: number; axes: readonly [V3, V3, V3]; focalPx: number; width: number; height: number; star: V3; shares: readonly (readonly number[])[] }
export function carried(was: Eye, now: Eye, radiusKm: number): { axes: V3[]; moved: V3 } {
  const on = (v: readonly number[]) => now.axes.map(a => a[0] * v[0]! + a[1] * v[1]! + a[2] * v[2]!) as unknown as V3, place = (e: Eye) => e.at.map(x => x * (radiusKm + e.altKm)), a = place(was), b = place(now);
  return { axes: was.axes.map(on), moved: on(a.map((x, i) => x - b[i]!)) };
}

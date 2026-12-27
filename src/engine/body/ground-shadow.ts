import type { V3 } from '../../core/sunlight';

export const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
export const add = (a: V3, b: V3, t = 1): V3 => [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t];
export const unit = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
export function groundOpen(p: V3, way: V3, radiusKm: number, topKm: number, height: (d: V3) => number, step = 0.05): number {
  for (let t = 0; t < 4 * radiusKm;) {
    const q = add(p, way, t), r = Math.hypot(...q), up = r - radiusKm; if (up > topKm && dot(q, way) > 0) return 1;
    const gap = up - height(unit(q)); if (gap < 0) return 0; t += Math.max(gap * 0.5, step);
  }
  return 1;
}

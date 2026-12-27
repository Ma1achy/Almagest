import type { V3 } from '../../core/sunlight';

export function eyeOf(centreKm: readonly number[], axes: readonly V3[], rgKm: number): { eye: V3; right: V3; up: V3; fwd: V3 } {

  const e = axes.map(a => [a[0], -a[1], a[2]] as V3), on = (v: readonly number[]) => e.map(a => a[0] * v[0]! + a[1] * v[1]! + a[2] * v[2]!) as V3;
  return { eye: on([-centreKm[0]! / rgKm, centreKm[1]! / rgKm, -centreKm[2]! / rgKm]), right: on([1, 0, 0]), up: on([0, 1, 0]), fwd: on([0, 0, -1]) };
}
export function window(centreKm: readonly number[], reachKm: number, focal: number, width: number, height: number, bent = 0): { x: number; y: number; w: number; h: number } | null {
  const [x, y, z] = centreKm as V3, d = Math.hypot(x, y, z), all = { x: 0, y: 0, w: width, h: height };

  const half = Math.max(bent, d > 1.05 * reachKm ? 1.1 * reachKm / Math.sqrt(d * d - reachKm * reachKm) : Infinity);

  if (half > 2 || bent > .5) return all;
  if (z > -.05 * d) return z > half * d ? null : all;

  const r = half * focal * (d / -z) ** 2, cx = width / 2 - x / z * focal, cy = height / 2 - y / z * focal, x0 = Math.max(0, Math.floor(cx - r)), y0 = Math.max(0, Math.floor(cy - r)), x1 = Math.min(width, Math.ceil(cx + r)), y1 = Math.min(height, Math.ceil(cy + r));
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

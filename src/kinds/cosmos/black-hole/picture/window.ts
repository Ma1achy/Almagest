import type { Vector3 } from '../../../../core/math/vec';

export interface PixelWindow { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
export interface HoleEye { readonly eye: Vector3; readonly right: Vector3; readonly up: Vector3; readonly fwd: Vector3 }

// source: e0d9805e3 src/engine/body/disc-view.ts; the picture's axes are right, down and behind the eye
export function eyeOf(centreM: readonly number[], axes: readonly Vector3[], unitM: number): HoleEye {
  const turned = axes.map(axis => [axis[0], -axis[1], axis[2]] as Vector3);
  const on = (v: Vector3) => turned.map(axis => axis[0] * v[0] + axis[1] * v[1] + axis[2] * v[2]) as Vector3;
  return { eye: on([-centreM[0]! / unitM, centreM[1]! / unitM, -centreM[2]! / unitM]), right: on([1, 0, 0]), up: on([0, 1, 0]), fwd: on([0, 0, -1]) };
}

export function windowOf([x, y, z]: Vector3, reachM: number, focalPx: number, width: number, height: number): PixelWindow | undefined {
  const distanceM = Math.hypot(x, y, z), all = { x: 0, y: 0, w: width, h: height };
  const half = distanceM > 1.05 * reachM ? 1.1 * reachM / Math.sqrt((distanceM - reachM) * (distanceM + reachM)) : Infinity;
  if (half > 2) return all;
  if (z > -.05 * distanceM) return z > half * distanceM ? undefined : all;
  const r = half * focalPx * (distanceM / -z) ** 2, cx = width / 2 - x / z * focalPx, cy = height / 2 - y / z * focalPx;
  const x0 = Math.max(0, Math.floor(cx - r)), y0 = Math.max(0, Math.floor(cy - r)), x1 = Math.min(width, Math.ceil(cx + r)), y1 = Math.min(height, Math.ceil(cy + r));
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : undefined;
}

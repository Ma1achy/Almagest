import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Sphere } from '../scene';
import { each } from '../../../../core/math/components';

export const unit = (v: readonly number[]): Vector3 => { const l = Math.hypot(...v); return [v[0]! / l, v[1]! / l, v[2]! / l]; };
export const cross = (a: Vector3, b: Vector3): Vector3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
export function moonBefore(eye: Vector3, sun: Sphere, up: Vector3, [size, r, u]: readonly [size: number, right: number, up: number], farM = 3.8e8): Sphere {
  const to = sun.position.map((x, i) => x - eye[i]!), l = Math.hypot(...to), z = each(i => to[i]! / l), half = Math.asin(sun.radiusM / l), high = unit(up.map((x, i) => x - z[i]! * dot(up, z))), right = cross(z, high), w = unit(z.map((x, i) => x + Math.tan(half) * (r * right[i]! + u * high[i]!)));
  return { id: 'moon', position: each(i => eye[i]! + farM * w[i]!), radiusM: farM * Math.sin(size * half), temperatureK: 0, albedo: 0.12 };
}
export function between(body: Sphere, star: Sphere, cover: Sphere): boolean {
  const to = each(i => star.position[i]! - body.position[i]!), at = each(i => cover.position[i]! - body.position[i]!);
  const d = Math.hypot(...to), t = (to[0] * at[0] + to[1] * at[1] + to[2] * at[2]) / d;
  if (t < -cover.radiusM - body.radiusM || t > d) return false;
  const off = Math.hypot(...each(i => at[i]! - to[i]! * t / d)), s = Math.max(0, t / d);
  return off < 1.01 * (body.radiusM * (1 - s) + star.radiusM * s + cover.radiusM);
}

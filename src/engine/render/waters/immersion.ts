import { cross, dot, sub, unit, type Vector3 } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { waterRows, type FlatScene } from '../debug-picture/scene';

export type Immersion = readonly [triangle: number, u: number, v: number, depthM: number];

export function immersion(water: FlatScene['water'], start: number, eyeM: Vec3): Immersion | undefined {
  const { floats, stride } = water;
  const low = waterRows.float('low');
  const point = (at: number): Vector3 => [
    floats[at]! + floats[at + low]!, floats[at + 1]! + floats[at + low + 1]!, floats[at + 2]! + floats[at + low + 2]!,
  ];
  // source: Möller and Trumbore 1997, radial intersection with the drawn wet triangle.
  const a = point(start), ab = sub(point(start + stride), a), ac = sub(point(start + 2 * stride), a);
  const up = unit(eyeM), p = cross(up, ac), det = dot(ab, p);
  if (!det) return;
  const from = sub(eyeM, a), u = dot(from, p) / det;
  if (u < 0 || u > 1) return;
  const q = cross(from, ab), v = dot(up, q) / det;
  if (v < 0 || u + v > 1) return;
  const depthM = dot(ac, q) / det;
  const i = start + waterRows.float('location') + 3;
  const bedM = (1 - u - v) * floats[i]! + u * floats[i + stride]! + v * floats[i + 2 * stride]!;
  if (depthM > 0 && depthM < bedM) return [start / (3 * stride) + 1, u, v, depthM];
}

import { cross as cross3 } from '../../../core/math/vec';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import type { FlatPoint } from '../debug-picture/scene';

export function addOffset(center: Vector3, x: number, y: number, z: number): FlatPoint {
  return [center[0] + x, center[1] + y, center[2] + z];
}

export function unit3(v: Vector3): Vector3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 1e-12 ? [v[0] / len, v[1] / len, v[2] / len] : [0, 0, 1];
}


export function basisAround(axis: Vector3): readonly [Vector3, Vector3, Vector3] {
  const n = unit3(axis);
  const ref: Vector3 = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const e1 = unit3(cross3(ref, n));
  const e2 = cross3(n, e1);
  return [e1, e2, n];
}

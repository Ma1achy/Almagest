import type { Vector3 } from '../../../core/physics/light/sunlight';
import { cross } from '../terrain-processes/noise';

export function eastNorthAt(dir: Vector3): [east: Vector3, north: Vector3] {
  const flat = Math.hypot(dir[0], dir[1]);
  const east: Vector3 = flat > 1e-8 ? [-dir[1] / flat, dir[0] / flat, 0] : [0, 1, 0];
  return [east, cross(dir, east)];
}

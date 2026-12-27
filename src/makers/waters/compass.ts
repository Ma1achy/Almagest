import type { V3 } from '../../core/light/sunlight';
import { cross } from '../land/noise';

export function eastNorthAt(dir: V3): [east: V3, north: V3] {
  const flat = Math.hypot(dir[0], dir[1]);
  const east: V3 = flat > 1e-8 ? [-dir[1] / flat, dir[0] / flat, 0] : [0, 1, 0];
  return [east, cross(dir, east)];
}

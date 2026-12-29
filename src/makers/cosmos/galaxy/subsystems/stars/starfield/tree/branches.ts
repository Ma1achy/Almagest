import type { Vec3 } from '../../../../../../../core/physics/frames/coordinates';

export function visitRing([a, b, c]: Vec3, ring: number, visit: (x: number, y: number, z: number) => void) {
  for (let x = -ring; x <= ring; x++) for (let y = -ring; y <= ring; y++) {
    const step = Math.abs(x) === ring || Math.abs(y) === ring ? 1 : 2 * ring;
    for (let z = -ring; z <= ring; z += step) visit(a + x, b + y, c + z);
  }
}

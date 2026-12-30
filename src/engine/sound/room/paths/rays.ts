import { draw } from '../../../../core/random/chain';
import type { Vector3 } from '../../../simulate/solid/geometry/vec';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
// source: Hannay & Nye 2004 Fibonacci lattice on S^2 with seeded SO(3) rotation from core/random/chain.ts.
export function cellRayDirections(cellSeed: number, count: number): Vector3[] {
  const rotAz = 2 * Math.PI * draw(cellSeed, 'sound.rot-az', 0);
  const rotCos = 2 * draw(cellSeed, 'sound.rot-z', 0) - 1, rotSin = Math.sqrt(Math.max(0, 1 - rotCos * rotCos));
  const rotRoll = 2 * Math.PI * draw(cellSeed, 'sound.rot-roll', 0);
  const ca = Math.cos(rotAz), sa = Math.sin(rotAz), cr = Math.cos(rotRoll), sr = Math.sin(rotRoll);
  const zAxis: Vector3 = [rotSin * ca, rotSin * sa, rotCos];
  const xBase: Vector3 = [-sa, ca, 0];
  const yBase: Vector3 = [-rotCos * ca, -rotCos * sa, rotSin];
  const xAxis: Vector3 = [xBase[0] * cr + yBase[0] * sr, xBase[1] * cr + yBase[1] * sr, xBase[2] * cr + yBase[2] * sr];
  const yAxis: Vector3 = [-xBase[0] * sr + yBase[0] * cr, -xBase[1] * sr + yBase[1] * cr, -xBase[2] * sr + yBase[2] * cr];

  const dirs: Vector3[] = [];
  for (let i = 0; i < count; i++) {
    const z = 1 - (2 * (i + 0.5)) / count;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    const phi = i * GOLDEN_ANGLE;
    const lx = r * Math.cos(phi), ly = r * Math.sin(phi);
    dirs.push([
      lx * xAxis[0] + ly * yAxis[0] + z * zAxis[0],
      lx * xAxis[1] + ly * yAxis[1] + z * zAxis[1],
      lx * xAxis[2] + ly * yAxis[2] + z * zAxis[2],
    ]);
  }
  return dirs;
}

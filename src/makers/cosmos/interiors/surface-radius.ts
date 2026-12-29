import { len, unit } from '../../../core/math/vec';
import type { ShapeSolution } from '../../../core/physics/dynamics/hydrostatic';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { failed, succeeded, type Result } from '../../../core/result';
import type { InsideFault } from './records';

export function surfaceRadiusAlong(shape: ShapeSolution, direction: Readonly<Vector3>): Result<number, InsideFault> {
  const length = len(direction);
  if (!(length > 0 && Number.isFinite(length))) return failed({ kind: 'invalid-direction', direction });
  const [x, y, z] = unit(direction, length);
  const { equatorialRadiusM, polarRadiusM } = shape;
  // source: Intersection of the ray r*(x,y,z) with (X²+Y²)/a² + Z²/b² = 1.
  return succeeded(equatorialRadiusM / Math.hypot(x, y, z * (equatorialRadiusM / polarRadiusM)));
}

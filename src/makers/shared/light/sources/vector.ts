import { magnitude, unit } from '../../../../core/math/vec';
import type { Vec3 } from '../records';

export { dot as dotVec, sub as subVec } from '../../../../core/math/vec';

export function normVec(v: Vec3): { readonly dir: Vec3; readonly length: number } {
  const length = magnitude(v);
  return { dir: length > 0 ? unit(v, length) : [0, 0, 1], length };
}

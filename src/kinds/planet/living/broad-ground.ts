import type { V3 } from '../../../core/sunlight';
import { smoothAt } from './crust';
import { N, broad, large, readAt, shape, type Globe } from './globe';
import type { Planet } from './record';

export function broadGroundM(p: Planet, g: Globe, d: V3): number {
  if (!g.crust) return broad(large(p, d), g.shore, p);
  return shape(g.crust, p, d).h + (g.basins ? smoothAt(g.basins.lift, N, d, readAt) : 0);
}

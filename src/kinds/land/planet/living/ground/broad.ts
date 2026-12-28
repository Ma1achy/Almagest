import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { smoothAt } from '../../../../../makers/land/planet-sites/living/crust';
import { GLOBE_SIDE, broad, large, readAt, shape, type Globe } from '../../../../../makers/land/planet-sites/living/globe';
import type { Planet } from '../../../../../makers/land/planet-sites/living/record';

export function broadGroundM(p: Planet, g: Globe, d: Vector3): number {
  if (!g.crust) return broad(large(p, d), g.shore, p);
  return shape(g.crust, p, d).h + (g.basins ? smoothAt(g.basins.lift, GLOBE_SIDE, d, readAt) : 0);
}

export const mountainsAt = (p: Planet, g: Globe, d: Vector3): number => (g.crust ? shape(g.crust, p, d) : large(p, d)).range;

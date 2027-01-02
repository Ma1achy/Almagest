import { CELLS, faceOf } from '../../../../../core/math/geometry/cube';
import { two } from '../../../../../core/math/det';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { large, shape, type Charter, type Globe } from '../../../../../makers/land/planet-sites/living/globe';
import { livingPlaces } from '../../../../../makers/land/planet-sites/living/ground/relief';
import type { Planet } from '../../../../../makers/land/planet-sites/living/record';

// source: A3 vent comparison at patch level 9 in living/ground/broad.test.ts
export function broadFormM(planet: Planet, globe: Charter | Globe, radiusM: number, d: Vector3, level = 9, surface: 'top' | 'bed' = 'top'): number {
  const { face, u, v } = faceOf(d);
  const nodes = CELLS / 2 * two(level);
  const point = livingPlaces({ planet, globe, radiusM }, face, level, (u + 1) * nodes, (v + 1) * nodes, 1, 1);
  const bedM = point.fill(0);
  return surface === 'bed' ? bedM : point.sheet.h[0]!;
}
export const broadGroundM = (planet: Planet, globe: Globe, d: Vector3, level?: number): number => broadFormM(planet, globe, globe.seasonal.record.radiusM, d, level);

export const mountainsAt = (p: Planet, g: Globe, d: Vector3): number => (g.crust ? shape(g.crust, p, d) : large(p, d)).range;

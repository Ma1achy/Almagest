import { spin, sub, unit, type Vector3 } from '../../core/math/vec';
import type { Sphere } from '../../engine/simulate/worlds/scene';

// source: OURS, so far from the full face that the relief near the edge of the day throws shade
const ASIDE_RAD = 35 * Math.PI / 180;

export function firstSight(world: Sphere, spheres: readonly Sphere[]): { readonly side: Vector3; readonly up: Vector3 } | undefined {
  const star = spheres.find(({ temperatureK }) => temperatureK > 0);
  if (!star || world.temperatureK > 0) return undefined;
  const up = unit(world.spin?.pole ?? [0, 0, 1]);
  return { side: spin(unit(sub(star.position, world.position)), up, -ASIDE_RAD), up };
}

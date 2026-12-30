import * as det from '../../../../../core/math/det';
import { add, dot, scale, type Vector3 } from '../../../../../core/math/vec';
import { hourAngleAt, sinDeclinationAt } from '../../../../../makers/land/weather/sun';
import type { WeatherWorld } from '../../../../../makers/land/weather/records';
import type { Moment } from '../../../../../universe/time/clock';
import type { Body } from '../../../../../universe/systems/record';

export function towardStar(world: WeatherWorld, direction: Vector3, moment: Moment): Vector3 {
  const sinDeclination = sinDeclinationAt(world, moment), cosDeclination = Math.sqrt(1 - sinDeclination * sinDeclination);
  const noon = det.atan2(direction[1], direction[0]) - hourAngleAt(world, direction, moment) / world.sky.spinWay;
  return [cosDeclination * det.cos(noon), cosDeclination * det.sin(noon), sinDeclination];
}

// source: the ring lies flat in the plane of the equator; the ray to the star crosses it at most once, and passes exp(-depth / |sin B|) of the light, B the star's height over the ring plane.
export function ringPasses(ring: Body['ring'], place: Vector3, star: Vector3): number {
  if (!ring || Math.abs(star[2]) < 1e-9) return 1;
  const way = -place[2] / star[2];
  if (!(way > 0)) return 1;
  const at = add(place, scale(star, way));
  const radiusM = Math.sqrt(dot(at, at) - at[2] * at[2]);
  return radiusM >= ring.inner && radiusM <= ring.outer ? det.exp(-ring.depth / Math.abs(star[2])) : 1;
}

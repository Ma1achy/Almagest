import type { Vector3 } from '../../../core/physics/light/sunlight';
import type { Moment } from '../../../universe/time/clock';
import { seasonStateAt } from '../terrain-processes/climate';
import type { WeatherWorld } from './records';

// source: sine of the Earth's tilt, 23.44 degrees
const EARTH_SIN_TILT = 0.398;

export const summerAt = (world: WeatherWorld, moment: Moment): number =>
  Math.max(-1.5, Math.min(1.5, seasonStateAt(world.sky, moment).sinDeclination / EARTH_SIN_TILT));

export const hourAngleAt = (world: WeatherWorld, dir: Vector3, moment: Moment): number =>
  2 * Math.PI * seasonStateAt(world.sky, moment).noonTurn + world.sky.spinWay * Math.atan2(dir[1], dir[0]);

export function sunElevationRad(world: WeatherWorld, dir: Vector3, moment: Moment, earlierRad = 0): number {
  if (world.sky.locked) return Math.asin(Math.max(-1, Math.min(1, dir[0])));
  const { sinDeclination } = seasonStateAt(world.sky, moment), cosDeclination = Math.sqrt(1 - sinDeclination * sinDeclination);
  const cosLat = Math.sqrt(Math.max(0, 1 - dir[2] * dir[2]));
  return Math.asin(Math.max(-1, Math.min(1, dir[2] * sinDeclination + cosLat * cosDeclination * Math.cos(hourAngleAt(world, dir, moment) - earlierRad))));
}

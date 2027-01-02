import type { Vector3 } from '../../../core/physics/light/sunlight';
import type { Moment } from '../../../universe/time/clock';
import { seasonStateAt } from '../climate';
import type { WeatherWorld } from './records';

export const summerAt = (world: WeatherWorld, moment: Moment): number =>
  Math.sin(seasonStateAt(world.sky, moment).longitudeRad);

export const sinDeclinationAt = (world: WeatherWorld, moment: Moment): number =>
  seasonStateAt(world.sky, moment).sinDeclination;

// source: previous weather jet model, 22% modulation at Earth's solstice (sin(declination) = 0.398).
export const seasonalJetFactor = (hemisphereSinDeclination: number): number =>
  1 - (0.22 / 0.398) * hemisphereSinDeclination;

export const hourAngleAt = (world: Pick<WeatherWorld, 'sky'>, dir: Vector3, moment: Moment): number =>
  2 * Math.PI * seasonStateAt(world.sky, moment).noonTurn + world.sky.spinWay * Math.atan2(dir[1], dir[0]);

export function sunElevationRad(world: WeatherWorld, dir: Vector3, moment: Moment, earlierRad = 0): number {
  if (world.sky.locked) return Math.asin(Math.max(-1, Math.min(1, dir[0])));
  const { sinDeclination } = seasonStateAt(world.sky, moment), cosDeclination = Math.sqrt(1 - sinDeclination * sinDeclination);
  const cosLat = Math.sqrt(Math.max(0, 1 - dir[2] * dir[2]));
  return Math.asin(Math.max(-1, Math.min(1, dir[2] * sinDeclination + cosLat * cosDeclination * Math.cos(hourAngleAt(world, dir, moment) - earlierRad))));
}

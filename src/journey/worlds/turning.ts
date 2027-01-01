import { direction, faceOf } from '../../core/math/geometry/cube';
import { add, dot, scale } from '../../core/math/vec';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import { outward } from '../../universe/systems/orbits/outward';
import type { TileAt } from '../../universe/address/place-key';
import type { StarSystem } from '../../universe/systems/record';
import { steps, type Moment } from '../../universe/time/clock';
import { systemOf } from './bodies';
import type { System } from './system';

export function turningWith(record: StarSystem, sys: System, body: string, tS: number | Moment) {
  const ground = sys.ground(body, tS), flip = outward(record);
  const x = flip(ground.x), y = flip(ground.y), z = flip(ground.z);
  return {
    out: ([a, b, c]: Vec3): Vec3 => add(add(scale(x, a), y, b), z, c),
    in: (v: Vec3): Vec3 => [dot(v, x), dot(v, y), dot(v, z)],
  };
}
export const turningAt = (record: StarSystem, moment: Moment, body: string) => turningWith(record, systemOf(record, moment), body, steps(0));

export const tileWay = ({ face, level, i, j }: TileAt): Vec3 => direction(face, (2 * i + 1) / Math.pow(2, level) - 1, (2 * j + 1) / Math.pow(2, level) - 1);
export function tileToward(way: Vec3, level: number): TileAt {
  const { face, u, v } = faceOf(way), side = Math.pow(2, level);
  const index = (at: number) => Math.max(0, Math.min(side - 1, Math.floor((at + 1) / 2 * side)));
  return { face, level, i: index(u), j: index(v) };
}

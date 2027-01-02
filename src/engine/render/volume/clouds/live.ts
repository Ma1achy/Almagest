import { add, cross, dot, len, scale, sub, unit, type Vector3 } from '../../../../core/math/vec';
import type { Frame } from '../../../../core/physics/frames/coordinates';
import { eastNorth } from '../../../../core/physics/frames/stand';
import type { VolumeBoundRecord } from '../march/layout';
import type { Moment } from '../../../../universe/time/clock';
import type { FlatSpace } from '../../debug-picture/scene';
import { pointIn } from '../../light/near-lamps';
import { alongAxes } from '../../../../makers/land/planet-sites/land/ground/datum-radius';
import { cloudClock } from './puffs';

// source: OURS, a fire near clouds: a rod that shines evenly, W per steradian and micrometre in the bands of the air
export interface Flame { readonly fromM: Vector3; readonly toM: Vector3; readonly radiusM: number; readonly wSrUm: readonly number[] }
export interface FlameSpace extends FlatSpace { readonly flames: Flame[] }

const powerOf = ({ wSrUm }: Flame) => wSrUm.reduce((sum, x) => sum + x, 0);
// source: OURS, flames nearer to one another than they are long light the smoke round them as one
export function gathered(flames: readonly Flame[]): Flame[] {
  const held: Flame[] = [];
  for (const flame of [...flames].sort((a, b) => powerOf(b) - powerOf(a))) {
    const i = held.findIndex(one => len(sub(one.fromM, flame.fromM)) < len(sub(one.toM, one.fromM))), one = held[i];
    if (!one) { held.push(flame); continue; }
    const share = powerOf(flame) / (powerOf(one) + powerOf(flame)), between = (a: Vector3, b: Vector3) => add(scale(a, 1 - share), b, share);
    const fromM = between(one.fromM, flame.fromM);
    held[i] = { fromM, toM: between(one.toM, flame.toM), wSrUm: one.wSrUm.map((x, k) => x + flame.wSrUm[k]!),
      radiusM: Math.max(...[one, flame].map(each => each.radiusM + len(sub(each.fromM, fromM)))) };
  }
  return held;
}

const FLAMES_MOST = 8;
export function flamesIn(spaces: readonly FlatSpace[], body: Frame): Flame[] {
  return gathered(spaces.flatMap(space => ((space as Partial<FlameSpace>).flames ?? []).map(flame =>
    ({ ...flame, fromM: pointIn(space.frame, flame.fromM, body), toM: pointIn(space.frame, flame.toM, body) })))).slice(0, FLAMES_MOST);
}

// source: OURS, a trail that is made again each second must lie where it lay, and single precision holds half a metre at the radius of a world: what lies between the two origins is worked out here
type Origin = Pick<VolumeBoundRecord, 'up' | 'surfaceM' | 'dense'>;
export interface Column { readonly east: Vector3; readonly up: Vector3; readonly radiusM: number; readonly toBall?: Vector3 }
// source: air/part.wgsl airSpan, kilometres from the ground under the eye, along east, north and up, in the space where the figure of the world is a ball
export function liveRows(flames: readonly Flame[], clock: Moment | undefined, { east, up, radiusM, toBall }: Column, moving: readonly Origin[] = []): Float32Array {
  const axes = [east, cross(up, east), up] as const, out = new Float32Array(4 + 12 * flames.length + 4 * moving.length), offsets = 1 + 3 * flames.length;
  const local = (atM: Vector3): Vector3 => { const fromM = sub(alongAxes(atM, toBall), scale(up, radiusM)); return axes.map(axis => dot(axis, fromM) / 1000) as Vector3; };
  out.set([flames.length, clock === undefined ? 0 : cloudClock(clock), moving.length ? offsets : 0]);
  moving.forEach(({ up: over, surfaceM, dense }, i) => {
    const apart = sub(scale(up, radiusM), scale(over, surfaceM)), [e, n] = eastNorth(over);
    out.set([...[e, n, over].map(axis => dot(axis, apart) / 1000), Number(!!dense)], 4 * (offsets + i));
  });
  flames.forEach(({ fromM, toM, radiusM: wideM, wSrUm }, i) => {
    const from = local(fromM), way = sub(local(toM), from) as Vector3;
    out.set([...from, wideM / 1000, ...unit(way), len(way), ...wSrUm.map(x => x * 1e-6)], 4 + 12 * i);
  });
  return out;
}

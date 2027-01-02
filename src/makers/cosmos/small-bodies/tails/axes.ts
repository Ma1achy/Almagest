import { cross, dot, unit, type Vector3 } from '../../../../core/math/vec';
import type { CometState } from '../comet';

export type TailAsk = Pick<CometState, 'seed' | 'radiusM' | 'starWatts' | 'starKg' | 'fromStarM' | 'velocityMs' | 'monoxideToWater' | 'dioxideToWater' | 'dustLight' | 'grains'>;
export type TailAxes = readonly [out: Vector3, along: Vector3, pole: Vector3];

export function tailAxes({ fromStarM, velocityMs }: Pick<TailAsk, 'fromStarM' | 'velocityMs'>): TailAxes {
  const out = unit(fromStarM), pole = unit(cross(fromStarM, velocityMs));
  return [out, cross(pole, out), pole];
}
export const inTailAxes = ([out, along, pole]: TailAxes, v: Readonly<Vector3>): Vector3 => [dot(v, out), dot(v, along), dot(v, pole)];

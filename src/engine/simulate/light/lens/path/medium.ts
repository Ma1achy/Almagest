import { unit } from '../../../../../core/math/vec';
import type { Vector3 } from './kerr';
import { groupAdvance, groupDistances, groupSample } from './medium.twin';

export type Hole4 = readonly [x: number, y: number, z: number, m: number];
type MediumFault = { readonly kind: 'outside-index-domain'; readonly potential: number };
type MediumTraversal =
  | { readonly end: 'escaped'; readonly x: Vector3; readonly d: Vector3; readonly steps: number }
  | { readonly end: 'undecided'; readonly steps: number; readonly fault: MediumFault | { readonly kind: 'step-limit' } };

const MOST_STEPS = 4000;
const outside = (potential: number, steps: number): MediumTraversal =>
  ({ end: 'undecided', steps, fault: { kind: 'outside-index-domain', potential } });

export function mediumThrough(
  from: Vector3, sight: Vector3, holes: readonly Hole4[], centre: Vector3, radius: number, eta: number, each?: (at: Vector3) => void,
): MediumTraversal {
  const count = holes.length;
  let point = from;
  let here = groupSample(point, holes, count);
  const index = here[0]!;
  if (index === 0) return outside(here[1]!, 0);
  let momentum: Vector3 = [index * sight[0], index * sight[1], index * sight[2]];
  for (let steps = 1; steps <= MOST_STEPS; steps++) {
    each?.(point);
    const [distance, left] = groupDistances(point, unit(momentum), centre, radius, eta, holes, count);
    const [positionRow, momentumRow] = groupAdvance(point, momentum, distance!, here, holes, count);
    if (positionRow![3] === 0) return outside(momentumRow![3]!, steps);
    point = [positionRow![0]!, positionRow![1]!, positionRow![2]!];
    momentum = [momentumRow![0]!, momentumRow![1]!, momentumRow![2]!];
    here = groupSample(point, holes, count);
    if (here[0] === 0) return outside(here[1]!, steps);
    if (distance === left) {
      each?.(point);
      return { end: 'escaped', x: point, d: unit(momentum), steps };
    }
  }
  return { end: 'undecided', steps: MOST_STEPS, fault: { kind: 'step-limit' } };
}

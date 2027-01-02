import { add, len, scale, sub } from '../../../core/math/vec';
import { atTime, circle, period, through, type Elements, type State } from '../../../core/physics/orbits/conic';
import type { StarSystem } from '../../../universe/systems/record';
import type { Moment } from '../../../universe/time/clock';
import { outward } from '../../../universe/systems/orbits/outward';
import { rootOf, systemOf } from '../../worlds/bodies';
import type { System } from '../../worlds/system';

export interface Around {
  readonly record: StarSystem;
  readonly sys: System;
  readonly root: string;
  readonly body: string;
  readonly orbit: Elements;
}

export function around(record: StarSystem, moment: Moment, body: string, radiusM: number, state?: State): Around {
  const sys = systemOf(record, moment), world = sys.get(body);
  const orbit = state ? through(world.mu, state, 0) : circle(world.mu, radiusM, world.pole, 0);
  return { record, sys, root: rootOf(sys), body, orbit };
}

export function inSystem({ sys, root, body, orbit }: Around, tS: number, shiftS = 0): State {
  const own = atTime(orbit, tS + shiftS), base = sys.from(root, body, tS);
  return { r: add(base.r, own.r), v: add(base.v, own.v) };
}

export const turnS = ({ orbit }: Around) => period(orbit);

// source: a chord is looked at often enough that its nearest point to a body cannot be missed by more than a hundredth of its length
const LOOKS = 400;
export function clears(here: Around, path: (tS: number) => State, fromS: number, toS: number): boolean {
  const { sys, root, body } = here, least = sys.clear(body, false);
  for (let i = 0; i <= LOOKS; i++) {
    const t = fromS + (toS - fromS) * i / LOOKS;
    if (len(sub(path(t).r, sys.from(root, body, t).r)) < least) return false;
  }
  return true;
}

export const toScene = (record: StarSystem) => outward(record);
export const braked = (state: State, sinceS: number): State => ({ r: add(state.r, scale(state.v, sinceS / 2)), v: [0, 0, 0] });

import { standingOn } from '../../makers/land/planet-sites/land/ground/datum';
import { convertVector, type Frame } from '../../core/physics/frames/coordinates';
import type { Sphere } from '../../engine/simulate/worlds/scene';
import { Feet, type Footing, type Steps } from '../../engine/simulate/solid/feet';
import type { Put } from '../../engine/simulate/solid/space';
import { wet } from '../../makers/land/planet-sites/living/record';
import { EARTH_GRAVITY_MS2 } from '../../universe/systems/air/climate/math';
import { unit, upright, type Pose, type Rows, type Vector3 } from './travel';

// source: ESTIMATE, G times the mass of a sphere of rocky density 3300 kg/m³, divided by the square of its radius
export const walkingGravityMS2 = (body?: Pick<Sphere, 'gravity' | 'radiusM'>): Footing['gravity'] =>
  body ? body.gravity ?? 9.2e-7 * body.radiusM : EARTH_GRAVITY_MS2;

export const footing = (s: Sphere, height: Footing['height'], waves: () => number, version: () => number): Footing =>
  ({ radiusM: s.radiusM, figure: standingOn(s), gravity: walkingGravityMS2(s), height, ...s.planet && wet(s.planet) && { sea: true, waves }, version });

export function walked(feet: Feet, stage: Frame, ground: Frame, eye: Vector3, rows: Rows, move: Steps, puts: readonly Put[], steps: number): Pose | null {
  const on = (a: Vector3) => convertVector(a, stage, ground) as Vector3;
  const to = feet.go(eye, on([-rows[2][0], -rows[2][1], -rows[2][2]]), on(rows[0]), move, puts, steps);
  return to && { at: to, rows: upright(rows, unit(convertVector(feet.upAt(to), ground, stage) as Vector3), 1) };
}

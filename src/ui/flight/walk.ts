import { standingOn } from '../../makers/land/planet-sites/land/ground/datum';
import { convertVector, type Frame } from '../../core/physics/frames/coordinates';
import type { Sphere } from '../../engine/simulate/worlds/scene';
import { Feet, type Footing, type Steps } from '../../engine/simulate/solid/feet';
import type { Put } from '../../engine/simulate/solid/space';
import { wet } from '../../makers/land/planet-sites/living/record';
import { unit, upright, type Pose, type Rows, type Vector3 } from './travel';

// source: standing eye height, m
export const EYES = 1.7;

export const footing = (s: Sphere, height: Footing['height'], waves: () => number, version: () => number): Footing =>
  // source: ESTIMATE, rocky body density 3300 kg/m^3
  ({ radiusM: s.radiusM, figure: standingOn(s), gravity: s.gravity ?? 9.2e-7 * s.radiusM, height, ...s.planet && wet(s.planet) && { sea: true, waves }, version });

export function walked(feet: Feet, stage: Frame, ground: Frame, eye: Vector3, rows: Rows, move: Steps, puts: readonly Put[], steps: number): Pose | null {
  const on = (a: Vector3) => convertVector(a, stage, ground) as Vector3;
  const to = feet.go(eye, on([-rows[2][0], -rows[2][1], -rows[2][2]]), on(rows[0]), move, puts, steps);
  return to && { at: to, rows: upright(rows, unit(convertVector(feet.upAt(to), ground, stage) as Vector3), 1) };
}

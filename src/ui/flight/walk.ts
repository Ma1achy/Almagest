/** One step on foot, the same on every page that walks (engine/solid). */
import { convertVector, type Frame } from '../../core/camera/frames';
import type { Sphere } from '../../engine/worlds/scene';
import { Feet, type Footing, type Steps } from '../../engine/solid/feet';
import type { Put } from '../../engine/solid/space';
import { wet } from '../../kinds/planet/living/record';
import { unit, upright, type Pose, type Rows, type V3 } from './travel';

// source: standing eye height, m
export const EYES = 1.7;

export const footing = (s: Sphere, height: Footing['height'], waves: () => number, version: () => number): Footing =>
  // Without a weight of its own: a ball of rock, 3300 kg/m3.
  ({ radiusM: s.radiusM, gravity: s.gravity ?? 9.2e-7 * s.radiusM, height, ...s.planet && wet(s.planet) && { sea: true, waves }, version });

/** `eye`: on the ground's axes; `rows`: on the stage's. Where one stands and looks then, the eye on the ground's axes; null while nothing changes. */
export function walked(feet: Feet, stage: Frame, ground: Frame, eye: V3, rows: Rows, move: Steps, puts: readonly Put[], steps: number): Pose | null {
  const on = (a: V3) => convertVector(a, stage, ground) as V3;
  const to = feet.go(eye, on([-rows[2][0], -rows[2][1], -rows[2][2]]), on(rows[0]), move, puts, steps);
  return to && { at: to, rows: upright(rows, unit(convertVector(to, ground, stage) as V3), 1) };
}

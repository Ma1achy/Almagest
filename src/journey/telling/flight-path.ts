import { type Vector3, unit, across, cross, spin, len, angle, scale } from '../../core/math/vec';
import { type FramePosition, type Frame, convertVector, separationPc, commonFrame, move } from '../../core/physics/frames/coordinates';
import { gone } from './gone';

export type Rows = [Vector3, Vector3, Vector3];
export interface Point { eye: FramePosition; back: Vector3; nearPc: number }
export function directionIn(v: Vector3, from: Frame, to: Frame) {
  return unit(convertVector(v, from, to));
}
export function arc(from: Vector3, to: Vector3, t: number, pole = across(from)) {
  const normal = cross(from, to);
  return spin(from, len(normal) > 0 ? unit(normal) : pole, angle(from, to) * t);
}
export function upright([right, , back]: Rows, next: Vector3): Rows {
  const normal = cross(back, next);
  const x = spin(right, len(normal) > 0 ? unit(normal) : right, angle(back, next));
  const down = unit(cross(next, x));
  return [cross(down, next), down, next];
}
export function between(a: Point, b: Point, t: number): Point {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const deltaPc = separationPc(a.eye, b.eye), distancePc = len(deltaPc);
  const frame = commonFrame(a.eye.frame, b.eye.frame);
  const reverse = t > .5, start = reverse ? b : a, end = reverse ? a : b;
  const wayPc = gone(reverse ? 1 - t : t, distancePc, start.nearPc, end.nearPc);
  const shiftPc = distancePc ? scale(deltaPc, (reverse ? -1 : 1) * wayPc / distancePc) : deltaPc;
  const eye = move(start.eye, convertVector(scale(shiftPc, 1 / frame.unitPc), frame, start.eye.frame));
  const nearPc = Math.min(start.nearPc + wayPc, end.nearPc + distancePc - wayPc);
  return { eye, nearPc, back: arc(a.back, b.back, t) };
}

import { commonFrame, convertVector, move, separationPc, settle, type Frame, type FramePosition } from '../core/frames';
import { across, angle, cross, ease, len, scale, spin, unit, type V3 } from '../journey/vec';
import type { Where } from '../names/where';
import { filmMoment, type Moment } from '../universe/clock';
import type { FlightGalaxy } from './flight-galaxies';
import type { FlightSystem } from './flight-systems';
import { gone } from '../journey/gone';

export type Rows = [V3, V3, V3];
export interface Point { eye: FramePosition; back: V3; nearPc: number }
export interface Cue {
  stage: string;
  views: readonly string[];
  target?: Where;
  galaxy?: FlightGalaxy;
  visit?: FlightSystem;
}
type Motion = (t: number, moment: Moment) => Point;
interface Leg extends Cue { first: number; last: number; startRows: Rows; motion: Motion }

export function directionIn(v: V3, from: Frame, to: Frame) {
  return unit(convertVector(v, from, to));
}

export function arc(from: V3, to: V3, t: number, pole = across(from)) {
  const normal = cross(from, to);
  return spin(from, len(normal) > 0 ? unit(normal) : pole, angle(from, to) * t);
}

function upright([right, , back]: Rows, next: V3): Rows {
  const normal = cross(back, next);
  const x = spin(right, len(normal) > 0 ? unit(normal) : right, angle(back, next));
  const down = unit(cross(next, x));
  return [cross(down, next), down, next];
}

function between(a: Point, b: Point, t: number): Point {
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

export class FlightCourse {
  readonly legs: Leg[] = [];
  totalFrames = 0;
  rows: Rows;
  constructor(readonly fps: number, public point: Point) {
    if (!Number.isSafeInteger(fps) || fps < 1) throw RangeError('Choose a positive whole frame rate');
    const right = across(point.back);
    this.rows = [right, cross(point.back, right), point.back];
  }

  moment(frame = this.totalFrames) { return filmMoment(0n, frame, 1 / this.fps); }

  add(cue: Cue, seconds: number, motion: Motion) {
    const first = this.totalFrames, last = first + Math.ceil(seconds) * this.fps;
    this.legs.push({ ...cue, first, last, motion, startRows: this.rows });
    this.point = motion(1, this.moment(last));
    this.rows = upright(this.rows, this.point.back);
    this.totalFrames = last;
  }

  glide(cue: Cue, goal: Point | ((moment: Moment) => Point), leastS: number) {
    const start = this.point, end = typeof goal === 'function' ? goal(this.moment()) : goal;
    const d = len(separationPc(start.eye, end.eye));
    const stops = Math.log1p(d / start.nearPc) + Math.log1p(d / end.nearPc);
    // source: gone varies log distance ratio, peak slope of quintic ease is 15/8
    const seconds = Math.max(leastS, stops, 2 * angle(start.back, end.back));
    this.add(cue, seconds, (t, moment) => between(start, typeof goal === 'function' ? goal(moment) : end, t));
  }

  step(index: number) {
    const frame = Math.max(0, Math.min(this.totalFrames, index)), moment = this.moment(frame);
    const leg = this.legs.find(l => frame < l.last) ?? this.legs.at(-1)!;
    const share = (frame - leg.first) / (leg.last - leg.first);
    const point = leg.motion(ease(share), moment);
    const known = [leg.galaxy?.frame, leg.visit?.frame].filter((f): f is Frame => !!f);
    const eye = settle(point.eye, known);
    const view = leg.views[Math.min(leg.views.length - 1, Math.floor(share * leg.views.length))]!;
    return { frame, elapsedS: frame / this.fps, moment, stage: leg.stage, view, target: leg.target,
      galaxy: leg.galaxy, visit: leg.visit, eye, nearPc: point.nearPc, rows: upright(leg.startRows, point.back) };
  }
}

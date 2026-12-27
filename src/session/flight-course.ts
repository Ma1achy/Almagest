import { separationPc, settle, type Frame } from '../core/frames';
import { across, angle, cross, ease, len } from '../journey/vec';
import type { Where } from '../names/where';
import { filmMoment, type Moment } from '../universe/clock';
import type { FlightGalaxy } from './flight-galaxies';
import type { FlightSystem } from './flight-systems';
import { type Point, type Rows, upright, between } from '../journey/flight-path';
export interface Cue {
  stage: string;
  views: readonly string[];
  target?: Where;
  galaxy?: FlightGalaxy;
  visit?: FlightSystem;
}
type Motion = (t: number, moment: Moment) => Point;
interface Leg extends Cue { first: number; last: number; startRows: Rows; motion: Motion }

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

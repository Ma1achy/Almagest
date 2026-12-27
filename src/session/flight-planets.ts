import { at, convert, type Frame } from '../core/frames';
import { outward } from '../engine/body/system';
import { STAND } from '../engine/solid/visitor';
import { across, angle, cross, scale, spin, unit, type V3 } from '../journey/vec';
import type { Moment } from '../universe/clock';
import { arc, directionIn, type Point } from '../journey/flight-path';
import type { Cue, FlightCourse } from './flight-course';
import type { FlightGalaxy } from './flight-galaxies';
import { overPlanet } from './flight-landing';
import type { FlightSystem } from './flight-systems';

function groundPoint(root: Frame, visit: FlightSystem, moment: Moment, normal: V3, radiusM: number, nearM: number): Point {
  const { ground } = overPlanet(visit, moment);
  return { eye: at(ground, scale(normal, radiusM)), back: directionIn(normal, ground, root), nearPc: nearM * ground.unitPc };
}

function descend(course: FlightCourse, cue: Cue, visit: FlightSystem, root: Frame, depart: boolean) {
  const { planet, site } = visit;
  if (!site) return;
  const surfaceM = planet.radius + site.heightM, startM = 4 * planet.radius - surfaceM;
  const take = (t: number, moment: Moment) => {
    const aboveM = startM * (STAND / startM) ** t;
    return groundPoint(root, visit, moment, site.up, surfaceM + aboveM, aboveM);
  };
  const seconds = Math.log(startM / STAND);
  course.add({ ...cue, stage: 'descent', views: site.climate ?
    ['ground levels', 'height', 'warmth', 'rain', 'matter', 'where things stand'] :
    ['ground levels', 'height', 'matter'] }, seconds, take);
  const right = course.rows[0];
  const lift = (t: number, moment: Moment) => {
    const point = take(1, moment);
    const axis = unit(cross(point.back, cross(right, point.back)));
    return { ...point, back: spin(point.back, axis, -Math.PI / 2 * t) };
  };
  const ground = { ...cue, stage: 'ground', views: [site.climate ? 'where things stand' : 'matter'] };
  course.add(ground, 4, lift);
  course.add(ground, 3, (_, m) => lift(1, m));
  if (!depart) return;
  course.add(ground, 4, (t, m) => lift(1 - t, m));
  course.add({ ...cue, stage: 'climb', views: ['ground levels'] }, seconds, (t, m) => take(1 - t, m));
}

export function visitSystem(course: FlightCourse, disc: FlightGalaxy, visit: FlightSystem, first: boolean, depart: boolean) {
  const { system, frame, star, sun, planet, site } = visit, root = disc.frame.parent!;
  const target = { galaxy: disc.record.address, star };
  const stellar = { galaxy: disc, visit, target };
  const pole = outward(system)([0, 0, 1]);
  const reachM = Math.max(...system.bodies.filter(b => b.kind === 'planet' && b.orbit)
    .map(b => b.orbit!.a * (1 + b.orbit!.e)), ...system.belts.map(b => b.outer));
  const above = (m: number) => ({ eye: at(frame, scale(pole, m)), back: directionIn(pole, frame, root), nearPc: m * frame.unitPc });
  const overview = above(2.5 * reachM);
  const approach = unit(convert(course.point.eye, frame).offset);
  const toward = directionIn(approach, frame, root);
  course.glide({ ...stellar, stage: 'turn', views: ['star cells'] }, { ...course.point, back: toward }, 3);
  course.glide({ ...stellar, stage: 'star', views: ['star cells', 'stars'] },
    { eye: at(frame, scale(approach, 2.5 * reachM)), back: toward, nearPc: overview.nearPc }, 6);
  const systemView = { ...stellar, stage: 'system', views: ['orbits', 'zones'] };
  course.add(systemView, 6, t => {
    const v = arc(approach, pole, t);
    return { ...overview, eye: at(frame, scale(v, 2.5 * reachM)), back: directionIn(v, frame, root) };
  });
  if (first) {
    // source: original universe flight's five-radius view of a single star
    const close = above(5 * sun.radius);
    const detail = { ...stellar, stage: 'sun', target: { ...target, body: sun.id }, views: ['star disc'] };
    course.glide(detail, close, 5);
    course.add(detail, 2, () => close);
    course.glide(detail, overview, 5);
  }
  const world = { ...stellar, target: { ...target, body: planet.id }, stage: 'planet', views: ['planet'] };
  const initial = unit(convert(overview.eye, overPlanet(visit, course.moment()).ground).offset);
  const final = site?.up ?? across(initial);
  const orbit = (t: number, m: Moment) =>
    groundPoint(root, visit, m, arc(initial, final, t), 4 * planet.radius, 3 * planet.radius);
  course.glide(world, m => orbit(0, m), 6);
  const circle = { ...world, stage: 'around', views: ['planet', 'orbits'] };
  const sweepS = Math.max(5, 2 * angle(initial, final));
  course.add(circle, sweepS, orbit);
  descend(course, world, visit, root, depart);
  if (!depart) return;
  course.add(circle, sweepS, (t, m) => orbit(1 - t, m));
  course.glide(systemView, overview, 6);
}

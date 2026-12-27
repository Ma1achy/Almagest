import { SCENE_RD } from '../core/dynamics-units';
import { at, convert, move, UNIVERSE_CELL_PC, type Frame } from '../core/frames';
import { across, add, len, scale, sub, unit, type V3 } from '../journey/vec';
import { mpcOf, placeOf, type Sky } from '../universe/catalogue';
import { directionIn, type Point } from '../journey/flight-path';
import { FlightCourse } from './flight-course';
import { flightGalaxies, starsOf } from './flight-galaxies';
import { visitSystem } from './flight-planets';
import { flightSystems } from './flight-systems';
import { virialMpc, webCentreMpc, webRadiusMpc, webRoute } from './flight-web';

export async function destination(sky: Sky, made: (part: string) => void | Promise<void>) {
  const web = webRoute(sky);
  await made('Web route');
  const galaxies = flightGalaxies(sky, web.group.galaxy.place);
  const stars = new Map([galaxies.first, galaxies.disc].map(galaxy => [galaxy.frame.id, starsOf(sky, galaxy)]));
  await made('Galaxies and stars');
  const systems = flightSystems(galaxies.disc, stars.get(galaxies.disc.frame.id)!);
  await made('Systems and landing sites');
  return { route: { seed: sky.web.seed, web, ...galaxies, systems }, stars };
}
/** Plain records: whoever has them can work out the eye of any moment. */
export type Route = Awaited<ReturnType<typeof destination>>['route'];
export type RouteStars = Awaited<ReturnType<typeof destination>>['stars'];

function webFlight(goal: Route, fps: number) {
  const { filament, cluster, through, voidPath, group } = goal.web;
  const point = (p: V3, ahead: V3, nearMpc: number): Point => ({
    eye: { frame: goal.root, ...placeOf(p) }, back: scale(unit(ahead), -1), nearPc: nearMpc * UNIVERSE_CELL_PC,
  });
  const along = sub(filament.endMpc, filament.startMpc);
  // source: opening sphere tangent to the top and bottom of the 60 degree view
  const opening = point(add(webCentreMpc, unit(along), -2 * webRadiusMpc), along, webRadiusMpc);
  const course = new FlightCourse(fps, opening);
  course.add({ stage: 'load', views: ['seed', 'web cells'] }, 6, () => opening);
  course.glide({ stage: 'web', views: ['tree levels', 'galaxies'] },
    point(filament.startMpc, along, filament.spanMpc), 10);
  course.glide({ stage: 'filament', views: ['density', 'galaxies'] }, point(filament.endMpc, through, filament.spanMpc), 6);
  const centre = mpcOf(cluster.place), radius = virialMpc(cluster);
  const pass = add(centre, across(through), radius / 3);
  const clusterView = { stage: 'cluster', target: { galaxy: cluster.address }, views: ['galaxies'] };
  course.glide(clusterView, point(add(pass, through, -radius), through, radius), 5);
  const acrossVoid = sub(voidPath.endMpc, voidPath.startMpc);
  course.glide(clusterView, point(add(pass, through, radius), through, radius), 4);
  course.glide({ stage: 'web', views: ['galaxies'] }, point(voidPath.startMpc, acrossVoid, voidPath.spanMpc), 5);
  course.glide({ stage: 'void', views: ['galaxies'] }, point(voidPath.endMpc, acrossVoid, voidPath.spanMpc), 6);
  const groupMpc = mpcOf(group.galaxy.place), toward = unit(sub(groupMpc, voidPath.endMpc));
  const size = virialMpc(group.galaxy), side = across(toward);
  const groupView = { stage: 'group', target: { galaxy: group.galaxy.address }, views: ['galaxies'] };
  course.glide(groupView, point(add(groupMpc, toward, -3 * size), toward, 3 * size), 5);
  course.glide(groupView, point(add(groupMpc, side, 2 * size), scale(side, -1), 2 * size), 5);
  return course;
}

export function universeFlight(goal: Route, fps = 30) {
  const course = webFlight(goal, fps);
  const point = (frame: Frame, v: V3, back: V3, near: number) =>
    ({ eye: at(frame, v), back: directionIn(back, frame, goal.root), nearPc: near * frame.unitPc });
  for (const galaxy of [goal.first, goal.disc]) {
    const { frame, record } = galaxy, first = galaxy === goal.first;
    const target = { galaxy: record.address };
    const start = convert(course.point.eye, frame).offset;
    const from = unit(start);
    const approach = { galaxy, target, stage: first ? 'galaxy A' : 'galaxy B', views: ['galaxy forms', 'stars'] };
    if (!first) {
      const back = directionIn(from, frame, goal.root);
      const leaving = { galaxy: goal.first, views: ['stars'] };
      course.glide({ ...leaving, stage: 'turn' }, { ...course.point, back }, 4);
      const old = goal.first.frame;
      const leavePc = Math.min(old.radius * old.unitPc, len(start) * frame.unitPc / 2);
      const shift = scale(directionIn(from, frame, old), -leavePc / old.unitPc);
      course.glide({ ...leaving, stage: 'leaving galaxy A' },
        { eye: move(convert(course.point.eye, old), shift), back, nearPc: leavePc }, 5);
    }
    course.glide(approach, point(frame, scale(from, 6 * SCENE_RD), from, 6 * SCENE_RD), 7);
    if (first) {
      course.glide({ ...approach, stage: 'stars', views: ['stars', 'star cells'] },
        point(frame, scale(from, SCENE_RD / 2), from, SCENE_RD / 2), 6);
    } else {
      const disc = { ...approach, stage: 'disc' };
      const behind: V3 = [-1, 0, 0];
      course.glide({ ...disc, views: ['stars', 'density'] },
        point(frame, [-3 * SCENE_RD, 0, 0], behind, SCENE_RD), 9);
      course.glide({ ...disc, views: ['dust', 'gas', 'star cells', 'stars'] },
        point(frame, [SCENE_RD, 0, 0], behind, SCENE_RD), 7);
    }
  }
  goal.systems.forEach((visit, i) => visitSystem(course, goal.disc, visit, i === 0, i < goal.systems.length - 1));
  return course;
}

import { defaultCamera, mat3ToQuat, type CameraState, type FlightFrames } from '../core/camera';
import { convert } from '../core/frames';
import { systemFrames } from '../engine/body/scene';
import { placed } from '../engine/body/system';
import { directionIn } from '../journey/flight-path';
import type { FlightCourse } from './flight-course';
import type { Route } from './universe-flight';

export type FlightStep = ReturnType<FlightCourse['step']>;

export function flightFrame(goal: Route, step: FlightStep, width: number, height: number) {
  const { eye, rows, visit, moment, galaxy } = step;
  const scene = (galaxy ?? goal.first).frame;
  const flyPos = convert(eye, scene).offset;
  const camera: CameraState = {
    ...defaultCamera(width, height), mode: 'fly', winding: 1, fovYDeg: 60, digitalZoom: 1,
    flyPos, place: { at: eye, flyPos: [...flyPos] }, flyVel: [0, 0, 0],
    flyQuat: mat3ToQuat(rows.flatMap(row => directionIn(row, goal.root, scene))),
  };
  const bodies = visit && placed(visit.system, visit.frame, moment, convert(eye, visit.frame).offset, undefined, visit.planet.id);
  if (bodies) bodies.of = visit.star.in;
  const system = bodies && systemFrames(bodies);
  const frames: FlightFrames = { scene, ...system, known: [scene, ...system?.known ?? []] };
  return { camera, frames, bodies, galaxy: galaxy?.params, starCells: step.view === 'star cells',
    groundLevels: step.view === 'ground levels', things: step.view === 'where things stand' };
}

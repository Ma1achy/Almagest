import { type BodyScene, type Sphere, systemFrames } from './scene';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import type { Heater } from '../../../core/physics/light/heater';
import { unit, dot, cross } from '../../../makers/land/terrain-processes/noise';
import { type Moment, steps } from '../../../universe/time/clock';
import { convertVector } from '../../../core/physics/frames/coordinates';
import { SIGMA as STEFAN } from '../../../makers/land/terrain-processes/planet-surfaces/materials';

export interface BodyFrame {
  order: Sphere[];
  eyeKm: Vector3[];
  balls: Float32Array; sources: Float32Array; pairs: Float32Array; cover: Uint32Array;
  sourceRow: number[];

  days: { sphere: Sphere; day: Day }[];

  distanceM: number; extentM: number;

  width: number; height: number; focal: number;

  view: (v: readonly number[]) => Vector3;
}
export type LensFrame = Pick<BodyFrame, 'order' | 'eyeKm' | 'width' | 'height' | 'focal' | 'view'>;

export interface Day { pole: Vector3; noon: Vector3; side: Vector3; suns: Heater[]; spin: number }

const round = (x: number) => Math.round(x * 200) / 200;
export function dayOf(scene: BodyScene, s: Sphere, suns: readonly Sphere[]): Day {
  const to = suns.map(x => x.position.map((v, i) => v - s.position[i]!) as Vector3), pole = unit([...(s.spin?.pole ?? [0, 0, 1])] as Vector3), first = unit(to[0] ?? [1, 0, 0]);
  const up = dot(first, pole), noon = unit([first[0] - up * pole[0], first[1] - up * pole[1], first[2] - up * pole[2]]), side = cross(pole, noon);

  let spin = 2 * Math.PI / 1e9;
  if (s.spin?.way) spin = s.spin.way * 2 * Math.PI / s.spin.periodS;
  else if (s.spin) {
    const ground = (time: Moment) => systemFrames({ ...scene, time }).solid.find(x => x.frame.id === `${scene.frame.id}/${s.id}`)!.ground;
    const moved = convertVector(convertVector(noon, scene.frame, ground(scene.time)), ground(scene.time + steps(1e-3 * s.spin.periodS)), scene.frame) as Vector3;
    spin = Math.sign(dot(moved, side)) * 2 * Math.PI / s.spin.periodS;
  }
  return { pole, noon, side, spin, suns: suns.map((x, k) => {
    const l = Math.hypot(...to[k]!), v = unit(to[k]!);
    return {
      sinLatitude: round(dot(v, pole)),
      longitude: round(Math.atan2(dot(v, side), dot(v, noon))),
      watts: scene.calm ? Math.exp(Math.round(Math.log(STEFAN * x.temperatureK ** 4 * (x.radiusM / l) ** 2) / scene.calm) * scene.calm)
        : Math.round(STEFAN * x.temperatureK ** 4 * (x.radiusM / l) ** 2) };
  }) };
}

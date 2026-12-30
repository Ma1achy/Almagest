import type { Vector3 } from '../architecture/buildings/solid';

// source: cloud/settlements stage.ts harbour, coping lengths, breadth, top and bottom in metres.
export const coping = { lengthM: 6, widthM: 0.7, topM: 0.22, bottomM: -0.3 };

// source: ESTIMATE, cast iron dock bollard 0.3–0.5 m tall, rope bearing on the neck between foot and cap.
export const bollard = {
  profile: [[0.19, 0], [0.19, 0.05], [0.11, 0.07], [0.11, 0.3], [0.17, 0.31], [0.17, 0.36], [0, 0.36]] as [number, number][],
  tieM: 0.16,
};

export function tiePoint(xM: number, lengthM: number, side: number): Vector3 {
  return [xM + side * lengthM / 2, coping.widthM / 2, coping.topM + bollard.tieM];
}

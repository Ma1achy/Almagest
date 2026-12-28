import type { Vector3 } from '../../../../core/math/vec';
import { snNoise, snNoise3, snCellsAt } from './noise.twin';

export const starGradientNoise = (x: number, y: number, z: number, seed: number) => snNoise([x, y, z], seed);

export function starNoiseVector(point: Readonly<Vector3>, frequency: number, seed: number): Vector3 {
  const p = [point[0] * frequency, point[1] * frequency, point[2] * frequency];
  const values = snNoise3(p, seed);
  return [values[0]!, values[1]!, values[2]!];
}

export interface SupergranuleCell {
  readonly wall: number;
  readonly distance: number;
  readonly id: number;
}

export function supergranuleCellAt(x: number, y: number, z: number, seed: number, cellClock: number): SupergranuleCell {
  const cell = snCellsAt([x, y, z], seed, cellClock);
  return { wall: cell[0]!, distance: cell[1]!, id: cell[2]! };
}

export const supergranuleWall = (x: number, y: number, z: number, seed: number, cellClock: number) =>
  snCellsAt([x, y, z], seed, cellClock)[0]!;

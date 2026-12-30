import type { Metres } from '../../units';
import { each } from './components';
import type { Vector3 } from '../vec';

export type CartesianCell = readonly [x: number, y: number, z: number];

export const cartesianCell = (atM: Readonly<Vector3>, wideM: Metres): CartesianCell =>
  each(axis => Math.floor(atM[axis]! / wideM));

export const cellMiddleM = (cell: CartesianCell, wideM: Metres): Vector3 =>
  each(axis => (cell[axis]! + 0.5) * wideM);

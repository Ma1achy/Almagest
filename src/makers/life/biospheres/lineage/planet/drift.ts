import * as det from '../../../../../core/math/det';
import { byName, draw } from '../../../../../core/random/chain';
import { smooth } from '../../../../land/terrain/noise';

export function driftAt(seed: number, name: string, ageGyr: number, cellGyr: number): number {
  const at = ageGyr / cellGyr, cell = Math.floor(at), s = byName(seed, 'land', name), part = smooth(0, 1, at - cell);
  const of = (n: number) => 2 * draw(s, 'lineage.drift', n + 100000) - 1;
  return of(cell) + (of(cell + 1) - of(cell)) * part;
}

export const sinDeg = (deg: number) => det.sin(deg * Math.PI / 180);

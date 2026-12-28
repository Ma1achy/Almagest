import { Neighbours } from './neighbours';
import { Rand, hash4 } from '../../../surfaces/core';

interface Fin {
  centreM: number;
  lengthM: number;
  heightM: number;
  thicknessM: number;
  hole: number;
  baseM?: number;
}

export const finSpacingM = 150;
export const rowOffsetM = (j: number): number => 60 * ((j * 7) % 5);

export class FinGrid {
  private readonly grid = new Neighbours<Fin>((i, j, seed) => {
    const r = new Rand(hash4(i, j, 5, seed)), main = i === 0 && j === 0;
    return {
      centreM: main ? 0 : i * finSpacingM - rowOffsetM(j) + 40 * (r.u() - 0.5),
      lengthM: main ? 31 : 24 + 42 * r.u(),
      heightM: main ? 25 : 12 + 17 * r.u(),
      thicknessM: main ? 3.4 : 3 + 3 * r.u(),
      hole: main ? 1 : r.u() < 0.22 ? 0.6 : 0,
    };
  });

  at(i: number, j: number, seed: number): Fin {
    return this.grid.at(i, j, seed, finSpacingM);
  }
}

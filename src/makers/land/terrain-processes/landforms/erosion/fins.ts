import { Rand, hash4 } from '../../planet-surfaces/core';

interface Fin {
  seed: number;
  i: number;
  j: number;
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
  // source: Fins.solid visits three columns in each of three rows.
  private readonly cells: Fin[] = new Array(9);

  at(i: number, j: number, seed: number): Fin {
    const index = ((j % 3 + 3) % 3) * 3 + (i % 3 + 3) % 3;
    const had = this.cells[index];
    if (had && had.i === i && had.j === j && had.seed === seed) return had;
    const r = new Rand(hash4(i, j, 5, seed)), main = i === 0 && j === 0;
    return this.cells[index] = {
      seed, i, j,
      centreM: main ? 0 : i * finSpacingM - rowOffsetM(j) + 40 * (r.u() - 0.5),
      lengthM: main ? 31 : 24 + 42 * r.u(),
      heightM: main ? 25 : 12 + 17 * r.u(),
      thicknessM: main ? 3.4 : 3 + 3 * r.u(),
      hole: main ? 1 : r.u() < 0.22 ? 0.6 : 0,
    };
  }
}

import type { Vector3 } from '../../../core/physics/light/sunlight';
import type { ClimateCycle } from './cycle';
import { gridOf } from './grid';
import { routeRivers, type RiverNetwork } from './rivers';

export interface WorldClimate extends ClimateCycle {
  readonly rivers: RiverNetwork;
}

export function* routeClimateSteps(
  { record, solution, diurnalBaseAmpK }: ClimateCycle,
  down?: { n: number; elevationM: (dir: Vector3) => number },
): Generator<void, WorldClimate> {
  const n = down?.n ?? solution.cellsAFace;
  const grid = gridOf(n);
  const height = new Float32Array(grid.c);
  if (down && n !== solution.cellsAFace) {
    for (let i = 0; i < grid.c; i++) {
      height[i] = down.elevationM([grid.dir[3 * i]!, grid.dir[3 * i + 1]!, grid.dir[3 * i + 2]!]);
    }
  } else {
    for (let i = 0; i < grid.c; i++) {
      height[i] = solution.seaMask[i]! > 0.5 ? -solution.seaDepthM[i]! : solution.heightM[i]!;
    }
  }
  yield;
  const rivers = routeRivers(solution, n, height);
  yield;
  return { record, solution, rivers, diurnalBaseAmpK };
}

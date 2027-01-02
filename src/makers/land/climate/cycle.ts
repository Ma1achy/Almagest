import { EARTH_DAY_S, pow } from '../../../universe/systems/air/climate/math';
import type { ClimateRecord } from '../../../universe/systems/air/climate/record';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { solveClimateSteps } from './solve';
import type { ClimateSolution, SolveOptions } from './solve/state';

export interface ClimateCycle {
  readonly record: ClimateRecord;
  readonly solution: ClimateSolution;
  readonly diurnalBaseAmpK: number;
}

export function* solveClimateCycleSteps(
  record: ClimateRecord, elevationM: (dir: Vector3) => number, options: SolveOptions,
): Generator<void, ClimateCycle> {
  const solution = yield* solveClimateSteps(record, elevationM, options);
  // source: thermal-inertia diurnal swing scaling with air column mass (src/makers/land/terrain/history/world.ts)
  const colKgM2 = record.pressurePa / Math.max(record.gravityMS2, 0.2);
  const airDamp = 1 / (1 + pow(Math.max(colKgM2, 0) / 80, 0.55));
  const dayScale = Math.min(2.5, pow(Math.max(Math.abs(record.sky.spinS), 600) / EARTH_DAY_S, 0.35));
  return { record, solution, diurnalBaseAmpK: 120 * airDamp * dayScale };
}

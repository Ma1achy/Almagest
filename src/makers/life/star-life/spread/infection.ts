import { failed, succeeded, type Result } from '../../../../core/result';
import { PHYSICS, SOLAR, cellCountForCover, dimmedLuminosity, shellHeatW } from '../constants';
import { expExact } from '../random';
import {
  LAW,
  PORTED,
  course,
  phase,
  stageOf,
  type Course,
  type Laws,
  type Phase,
  type Stage,
} from '../rules';
import { SOL, type RuleStar } from '../system';

export { SOL } from '../system';

export interface ArcFlow {
  readonly out: number;
  readonly back: number;
  readonly flight: number;
  readonly flightBack: number;
  readonly fullOut: number;
  readonly fullBack: number;
  readonly powerOut: number;
  readonly powerBack: number;
  readonly push: number;
}

export interface Infection {
  readonly star: number;
  readonly stage: Stage;
  readonly cover: number;
  readonly age: number;
  readonly source: number;
  readonly predator: boolean;
  readonly cause: Phase['cause'];
  readonly line: number;
  readonly steps: number;
  readonly L: number;
  readonly arc: ArcFlow;
  readonly stored: number;
  readonly seed: number;
}

export function infection(star: RuleStar, c: Course | null, year: number, laws: Laws = PORTED): Infection {
  const emptyInfection: Infection = {
    star: star.id,
    stage: 'none',
    cover: 0,
    age: 0,
    source: -1,
    predator: false,
    cause: null,
    line: 0,
    steps: 0,
    L: star.L,
    arc: { out: 0, back: 0, flight: 0, flightBack: 0, fullOut: 0, fullBack: 0, powerOut: 0, powerBack: 0, push: 0 },
    stored: 0,
    seed: 0,
  };
  if (!c || year < c.t0) return emptyInfection;
  const currentPhase = phase(c, year, laws);
  const totalCells = cellCountForCover(currentPhase.cover, star.Rs * SOLAR.radiusM, laws.cell);
  const survival = 0.5 * expExact(c.r * c.days / 365.25);
  const cycleS = c.days * PHYSICS.dayS;
  const outPerS = 0.5 * totalCells / cycleS;
  const backPerS = outPerS * survival;
  return {
    star: star.id,
    stage: stageOf(currentPhase),
    cover: currentPhase.cover,
    age: year - c.t0,
    source: c.quarry,
    predator: c.home || year >= c.hunter,
    cause: currentPhase.cause,
    line: c.line,
    steps: c.steps,
    L: dimmedLuminosity(star.L, currentPhase.cover),
    arc: {
      out: outPerS,
      back: backPerS,
      flight: c.round.flight * PHYSICS.dayS,
      flightBack: c.round.flightBack * PHYSICS.dayS,
      fullOut: c.round.fullOut,
      fullBack: c.round.fullBack,
      powerOut: outPerS * c.round.outJ,
      powerBack: backPerS * c.round.backJ,
      push: LAW.push,
    },
    stored: dimmedLuminosity(star.L * SOLAR.luminosityW, 0) * currentPhase.cover - totalCells * shellHeatW(laws.cell) / 2,
    seed: c.seed,
  };
}

export type SolSearchFault = {
  readonly kind: 'stage-never-reached';
  readonly stage: Stage;
  readonly targetCover: number;
};

export function findSolAt(stage: Stage, targetCover: number, seed = 77): Result<Infection & { readonly year: number }, SolSearchFault> {
  const solCourse = course(SOL, 0, seed, -1, 0, 5);
  if (!solCourse) return failed({ kind: 'stage-never-reached', stage, targetCover });
  let previousCover = infection(SOL, solCourse, 0).cover;
  for (let year = 0; year < 400; year += 0.01) {
    const current = infection(SOL, solCourse, year);
    if (current.stage === stage && (current.cover - targetCover) * (previousCover - targetCover) <= 0) {
      return succeeded({ year, ...current });
    }
    previousCover = current.cover;
  }
  return failed({ kind: 'stage-never-reached', stage, targetCover });
}

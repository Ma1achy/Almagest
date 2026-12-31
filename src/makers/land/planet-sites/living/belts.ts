import { asin, exp } from '../../../../core/math/det';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { mix, smooth } from '../../terrain/noise';
import { cellEdge, levelAt } from './globe';
import type { Planet } from './record';

// source: OURS, the mean rain on land by latitude that climate/solve gives an Earth (seed 103): 2.28, 1.29, 0.45, 0.33, 0.60, 0.67, 0.46, 0.26 and 0.12 m a year from the equator
// to the pole, by the belts of its air: much where it rises, little about the edge of the first belt, more again in the storms beyond
const RAIN_M_YR = 0.9, MORE_PER_K = 0.03, WARM_K = 288, RISING = 1.8, SINKING = 0.33, STORMS = 1.15;
/** The rain on land that a world's belts promise before its climate is solved, in metres a year. */
export function rainFromAfar(p: Planet, d: Vector3): number {
  const wet = RAIN_M_YR * exp(MORE_PER_K * (levelAt(p, d) - WARM_K));
  if (p.still) return wet;
  const turn = Math.abs(asin(Math.max(-1, Math.min(1, d[2])))) / Math.max(cellEdge(p), 0.1);
  return wet * (turn < 1 ? mix(RISING, SINKING, smooth(0.1, 0.95, turn)) : mix(SINKING, STORMS, smooth(1.1, 1.9, turn)));
}

// source: OURS, fitted to the runoff of the same world: 1.28, 0.56, 0.10, 0.04, 0.19, 0.28, 0.08 and 0.07 m a year
const DRIES_M_YR = 1.8;
export const runoffFrom = (rainMYr: number): number => rainMYr * rainMYr / (rainMYr + DRIES_M_YR);

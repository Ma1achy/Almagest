import * as det from '../../core/math/det';
import { YEAR_S, phase, rate, type Moment } from '../time/clock';

const TAU = 2 * Math.PI, CELLS = 192, FIRST_MYR = 1e-3, MYR_S = 1e6 * YEAR_S;

// source: Simpson's rule, on cells fixed in age and finest just after the change begins, so that the sum runs smoothly with the age.
export function turnsAhead(radPerS: (ageMyr: number) => number, finalRadPerS: number, ageMyr: number, endMyr: number, fromMyr = 0): number {
  if (!(ageMyr < endMyr)) return 0;
  const over = (a: number) => radPerS(a) - finalRadPerS;
  let sum = 0, from = ageMyr;
  for (let i = 0; i <= CELLS && from < endMyr; i++) {
    const node = i === CELLS ? endMyr : fromMyr + FIRST_MYR * det.pow((endMyr - fromMyr) / FIRST_MYR, i / CELLS);
    if (node <= from) continue;
    sum += (node - from) / 6 * (over(from) + 4 * over((from + node) / 2) + over(node));
    from = node;
  }
  return sum * MYR_S / TAU;
}

export function anchoredPhase(finalPhase: number, periodNowS: number, periodFinalS: number, ahead: number, moment: Moment): number {
  const wanted = phase(moment, rate(periodFinalS)) + finalPhase - ahead;
  const turn = wanted - phase(moment, rate(periodNowS));
  return turn - Math.floor(turn);
}

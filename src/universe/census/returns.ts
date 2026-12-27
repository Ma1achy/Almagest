import * as det from '../det';
import { AGE_EDGES, TIMES, type Past } from './galaxy';
import { FURTHEST_GYR } from './cosmos';

export interface BirthStep {
  oldGyr: number;
  youngGyr: number;
  rateSunsYr: number;
  scaleKpc: number;
  oxygen: number;
}
export const births = (past: Past, nowGyr: number, stretch: number) =>
  Array.from({ length: past.steps }, (_, i) => ({
    oldGyr: nowGyr - TIMES[i]!, youngGyr: Math.max(0, nowGyr - TIMES[i + 1]!),
    rateSunsYr: past.rate[i]!, scaleKpc: past.disc[i]! * stretch, oxygen: past.oxygen[i]!,
  })).filter(step => step.rateSunsYr > 0);

// source: formation.arrange, older stars have wandered farther
export const gradientShare = (i: number) => [1, 1, .8, .45][i]!;

// source: tools/objects/elements/galaxy.py, cumulative delay kernels, 25 Myr midpoint quadrature.
// Unit return at solar birth for constant star formation over 13.5 - 4.6 Gyr.
function cumulative(rate: (delayGyr: number) => number) {
  const step = .025, integral = [0];
  for (let i = 0; i * step < FURTHEST_GYR; i++) integral.push(integral[i]! + rate((i + .5) * step));
  const at = (age: number) => {
    const t = Math.min(age / step, integral.length - 1), i = Math.floor(t);
    return integral[i]! + (t - i) * ((integral[i + 1] ?? integral[i]!) - integral[i]!);
  };
  const span = Math.round((13.5 - 4.6) / step);
  let solar = 0;
  for (let i = 0; i < span; i++) solar += at((i + .5) * step) / span;
  return (ageGyr: number) => at(ageGyr) / solar;
}
const ia = cumulative(t => t > .1 ? det.pow(t, -1.1) : 0);
const agb = cumulative(t => t > .15 ? det.pow(t, -.6) * det.exp(-t / 6) : 0);
const rapid = cumulative(t => t > .03 ? det.pow(t, -1.2) : 0);

export function returnsAt(history: readonly BirthStep[], radiusKpc: number, ageGyr: number) {
  let prompt = 0, iron = 0, winds = 0, neutron = 0;
  let oxygen = history[0]!.oxygen;
  for (const step of history) {
    const span = step.oldGyr - Math.max(ageGyr, step.youngGyr);
    if (span <= 0) break;
    oxygen = step.oxygen;
    const delayGyr = step.oldGyr - ageGyr - span / 2;
    const mass = span * step.rateSunsYr * det.exp(-radiusKpc / step.scaleKpc) / step.scaleKpc ** 2;
    prompt += mass;
    iron += mass * ia(delayGyr);
    winds += mass * agb(delayGyr);
    neutron += mass * rapid(delayGyr);
  }
  const group = AGE_EDGES.findIndex(edge => edge > ageGyr * 1e9) - 1;
  return { oxygen, gradient: gradientShare(group), ia: prompt ? iron / prompt : 0,
    agb: prompt ? winds / prompt : 0, r: prompt ? neutron / prompt : 0 };
}

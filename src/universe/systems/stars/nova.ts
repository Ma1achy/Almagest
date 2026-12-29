import { solarMassKg } from '../../../core/physics/constants';
import * as det from '../../../core/math/det';
import { seconds, steps, window, YEAR_S, type Moment } from '../../time/clock';
import { eventDraw, eventMoment, eventPatternSeed, lastWindowEvent } from './event-window';

/** Years since it was thrown off, m s-1, W in its lines, its seed and its axes as rows on the scene's. */
export interface ShellLook { years: number; speed: number; power: number; seed: number; axes: number[] }
export const shellRadius = (s: ShellLook) => s.years * YEAR_S * s.speed;
// source: ESTIMATE, century-old novae 1e31-1e33 erg/s (from memory), W
export const shellPower = (years: number) => 1e25 * Math.min(1, det.whole(100 / Math.max(years, 20), 2));
// source: PRIOR: one each time 3e-5 suns have fallen on it.
const BETWEEN_KG = 3e-5 * solarMassKg, LONGEST_S = 1e6 * YEAR_S;
export const betweenNovaeS = (rateKgS: number): number => { const everyS = BETWEEN_KG / rateKgS; return everyS < LONGEST_S ? everyS : Infinity; };
export interface Nova { number: bigint; at: Moment }
export function novaeBetween(rateKgS: number, seed: number, from: Moment, to: Moment, most: number): Nova[] {
  const everyS = betweenNovaeS(rateKgS), found: Nova[] = [];
  if (everyS === Infinity) return found;
  const every = steps(everyS);
  for (let number = window(from, every).number, last = window(to, every).number; number <= last && found.length < most; number++) {
    const at = eventMoment(seed, 'nova.at', number, every);
    if (at >= from && at < to) found.push({ number, at });
  }
  return found;
}
export function lastNova(rateKgS: number, seed: number, t: Moment): Nova | null {
  const everyS = betweenNovaeS(rateKgS);
  if (everyS === Infinity) return null;
  return lastWindowEvent(seed, 'nova.at', steps(everyS), t);
}
export function nextNova(rateKgS: number, seed: number, t: Moment): Nova | null {
  const everyS = betweenNovaeS(rateKgS);
  if (everyS === Infinity) return null;
  const every = steps(everyS);
  const { number } = window(t, every);
  const at = eventMoment(seed, 'nova.at', number, every);
  return at > t ? { number, at } : { number: number + 1n, at: eventMoment(seed, 'nova.at', number + 1n, every) };
}
// source: [A] a shell is seen for 400 years.
export function novaShell(rateKgS: number, seed: number, axes: number[], t: Moment): ShellLook | null {
  const last = lastNova(rateKgS, seed, t), years = last ? seconds(t - last.at) / YEAR_S : 0;
  if (!last || years < 15 || years > 400) return null;
  return {
    years,
    speed: 6e5 * det.pow(5, eventDraw(seed, 'nova.speed', last.number)),
    power: shellPower(years),
    seed: eventPatternSeed(seed, 'nova.shell', last.number),
    axes,
  };
}

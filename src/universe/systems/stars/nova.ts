import * as det from '../../det';
import { seconds, steps, window, words, YEAR_S, type Moment } from '../../time/clock';
import { draw } from '../../../core/chain';

/** Years since it was thrown off, m s-1, W in its lines, its seed and its axes as rows on the scene's. */
export interface ShellLook { years: number; speed: number; power: number; seed: number; axes: number[] }
export const shellRadius = (s: ShellLook) => s.years * YEAR_S * s.speed;
/** Light of its lines, W: as the shells of well watched novae a century old have [M, from memory: 1e31 to 1e33 erg/s], falling with the square of its age, as gas that thins cools. */
export const shellPower = (years: number) => 1e25 * Math.min(1, (100 / Math.max(years, 20)) ** 2);
// source: PRIOR: one each time 3e-5 suns have fallen on it.
const BETWEEN_KG = 3e-5 * 1.98847e30, LONGEST_S = 1e6 * YEAR_S;
export const betweenNovaeS = (rateKgS: number): number => { const everyS = BETWEEN_KG / rateKgS; return everyS < LONGEST_S ? everyS : Infinity; };
export interface Nova { number: bigint; at: Moment }
const novaIn = (number: bigint, every: bigint, seed: number): Nova => ({ number, at: number * every + (BigInt(Math.floor(draw(seed, 'nova.at', words(number)[0] | 0) * det.two(32))) * every >> 32n) });
export function novaeBetween(rateKgS: number, seed: number, from: Moment, to: Moment, most: number): Nova[] {
  const everyS = betweenNovaeS(rateKgS), found: Nova[] = [];
  if (everyS === Infinity) return found;
  const every = steps(everyS);
  for (let number = window(from, every).number, last = window(to, every).number; number <= last && found.length < most; number++) { const one = novaIn(number, every, seed); if (one.at >= from && one.at < to) found.push(one); }
  return found;
}
export function lastNova(rateKgS: number, seed: number, t: Moment): Nova | null {
  const everyS = betweenNovaeS(rateKgS);
  if (everyS === Infinity) return null;
  const every = steps(everyS), { number } = window(t, every), own = novaIn(number, every, seed);
  return own.at <= t ? own : novaIn(number - 1n, every, seed);
}
// source: [A] a shell is seen for 400 years.
export function novaShell(rateKgS: number, seed: number, axes: number[], t: Moment): ShellLook | null {
  const last = lastNova(rateKgS, seed, t), years = last ? seconds(t - last.at) / YEAR_S : 0;
  if (!last || years < 15 || years > 400) return null;
  const n = words(last.number)[0] | 0;
  return { years, speed: 6e5 * det.pow(5, draw(seed, 'nova.speed', n)), power: shellPower(years), seed: (n >>> 0) % 65536, axes };
}

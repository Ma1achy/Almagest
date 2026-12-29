import { steps, window, words, YEAR_S, type Moment } from '../clock';
import { draw } from '../../core/chain';

/** Years since it was thrown off, m s-1, W in its lines, its seed and its axes as rows on the scene's. */
export interface ShellLook { years: number; speed: number; power: number; seed: number; axes: number[] }
export const shellRadius = (s: ShellLook) => s.years * YEAR_S * s.speed;
/** Light of its lines, W: as the shells of well watched novae a century old have [M, from memory: 1e31 to 1e33 erg/s], falling with the square of its age, as gas that thins cools. */
export const shellPower = (years: number) => 1e25 * Math.min(1, (100 / Math.max(years, 20)) ** 2);
/** The shell round a white dwarf fed so fast, kg/s: it throws one off each time 3e-5 suns have fallen on it; seen for 400 years [A]. */
export function novaShell(rate: number, seed: number, axes: number[], t: Moment): ShellLook | null {
  const every = 3e-5 * 1.98847e30 / rate; if (!(every < 1e6 * YEAR_S)) return null; const w = window(t, steps(every)), [n] = words(w.number), years = ((w.share - draw(seed, 'nova.at', n) + 1) % 1) * every / YEAR_S; if (years < 15 || years > 400) return null;
  return { years, speed: 6e5 * 5 ** draw(seed, 'nova.speed', n), power: shellPower(years), seed: n % 65536, axes };
}

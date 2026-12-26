// Is anybody else using the graphics chip? A small fixed piece of work is sent alone, several times, before, between and after the
// blocks. On a free chip it always takes about the same time. No number here belongs to one machine: the best time ever seen on a
// machine is handed in, and the system's own use counter where there is one.
import { median, quantile, round } from './stats';

/** Times of the probe, in ms for one unit of work, sent one after another. The first few wake the chip and are not in here. */
export interface Probe { at: number; ms: readonly number[] }
export interface Evidence {
  probes: readonly Probe[];
  /** Best time of this probe ever seen on this machine. */
  history?: { bestMs: number } | null;
  /** Use of the chip in per cent, read from the system before our own work began; null where it cannot be read. */
  useBefore?: number | null;
}
export type State = 'clean' | 'contended' | 'unknown';
export interface Contention { state: State; why: string[]; bestMs: number | null; slowdown: number | null; driftPercent: number | null }

const SPREAD = 2, SLOW = 1.5, USE = 15;
export function contention(e: Evidence): Contention {
  const all = e.probes.flatMap(p => [...p.ms]).filter(x => x > 0 && Number.isFinite(x)), why: string[] = [], use = e.useBefore ?? null;
  if (use !== null && use > USE) why.push(`the system says the chip was ${Math.round(use)} % in use before we began`);
  if (all.length < 6) return { state: why.length ? 'contended' : 'unknown', why: [...why, 'too few probes'], bestMs: null, slowdown: null, driftPercent: null };
  const best = Math.min(...all, e.history?.bestMs ?? Infinity), probes = e.probes.filter(p => p.ms.length);
  for (const p of probes) {
    const m = median(p.ms), high = quantile(p.ms, .9), at = `probe at ${round(p.at / 1000, 1)} s`;
    // Others' work comes in pieces: most of our probes wait for one, or some do.
    if (m > SLOW * best) why.push(`${at}: usually ${round(m / best, 2)} times the best time (others' work, or a hot chip)`);
    else if (high > SPREAD * best) why.push(`${at}: now and then ${round(high / best, 2)} times the best time`);
  }
  const drift = probes.length > 1 ? round(100 * (median(probes[probes.length - 1]!.ms) / median(probes[0]!.ms) - 1), 1) : null;
  const out = { bestMs: round(best, 5), slowdown: round(median(all) / best, 2), driftPercent: drift };
  if (why.length) return { state: 'contended', why, ...out };
  // An even load slows every probe alike and shows nowhere but against an earlier run, or in the system's counter.
  if (use === null && !e.history) return { state: 'unknown', why: ['no earlier probe on this machine and no use counter: an even load would not show'], ...out };
  return { state: 'clean', why: [], ...out };
}

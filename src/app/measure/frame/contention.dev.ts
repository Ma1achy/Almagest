import { median, quantile, round } from './stats.dev';

export interface Probe { at: number; ms: readonly number[] }
export interface Evidence {
  probes: readonly Probe[];
  history?: { bestMs: number } | null;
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
    if (m > SLOW * best) why.push(`${at}: usually ${round(m / best, 2)} times the best time (others' work, or a hot chip)`);
    else if (high > SPREAD * best) why.push(`${at}: now and then ${round(high / best, 2)} times the best time`);
  }
  const drift = probes.length > 1 ? round(100 * (median(probes[probes.length - 1]!.ms) / median(probes[0]!.ms) - 1), 1) : null;
  const out = { bestMs: round(best, 5), slowdown: round(median(all) / best, 2), driftPercent: drift };
  if (why.length) return { state: 'contended', why, ...out };
  if (use === null && !e.history) return { state: 'unknown', why: ['no earlier probe on this machine and no use counter: an even load would not show'], ...out };
  return { state: 'clean', why: [], ...out };
}

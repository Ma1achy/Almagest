import { goodOf } from './goods';
import type { Flows } from './economy';

// source: OURS, a price is counted in hours of work; a megajoule of heat or current costs a tenth of an hour
const HOURS_PER_MJ = 0.1;
// source: OURS, a price rises with need over supply as its square root
const SCARCITY = 0.5;

export function costsOf(flows: Flows): Readonly<Record<string, number>> {
  const costs: Record<string, number> = {};
  const makers = new Map(flows.runs.flatMap(run => run.making.gives.map(p => [p.good, run.making] as const)));
  const costOf = (good: string): number => {
    const known = costs[good];
    if (known !== undefined) return known;
    costs[good] = 0;
    const m = makers.get(good);
    if (!m) return 0;
    const outKg = m.gives.reduce((s, p) => s + p.kg, 0);
    const hours = m.workHours + (m.heatJ + m.powerJ) / 1e6 * HOURS_PER_MJ + m.takes.reduce((s, p) => s + p.kg * costOf(p.good), 0);
    return costs[good] = hours / outKg;
  };
  for (const good of makers.keys()) costOf(good);
  return costs;
}

export const priceOf = (cost: number, needKg: number, supplyKg: number): number => supplyKg > 0 ? cost * (needKg / supplyKg) ** SCARCITY : Infinity;

export const stockDays = (good: string, bufferDays: number): number => Math.min(bufferDays, goodOf(good).keepsDays);

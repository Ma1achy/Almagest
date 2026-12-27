import type { BirthDisc } from './birth-disc';
import { Chance, STREAM_IDS } from '../chance';
import { ingredients, type Sort } from '../discs/ingredients';
import { supply } from './supply';

export interface Seedling { a: number; m: number; e: number | null; sort: Sort; own: number }

export function feedSeeds(seeds: Seedling[], c: Chance, disc: BirthDisc, drift: number, wet: number, twinOffset: number,
  twins: { gas: number; ground: number }) {
  const collect = (p: Seedling) => ({ ...p, sample: ingredients(c, p.sort, p.own, p.a / drift, disc, wet, p.m) });
  const possible = seeds.map(collect).filter(p => p.sample.formedAu < disc.settlingAu);
  const candidates = possible.map(p => {
    const two = c.u(STREAM_IDS.twin, p.own, 0) < Math.max(twins.gas, twins.ground);
    const twin = two ? collect({ ...p, m: p.m * (.3 + .7 * c.u(STREAM_IDS.twin, p.own, 1)), own: twinOffset + p.own }) : null;
    return { ...p, twin };
  });
  const scale = supply(disc, candidates.flatMap(p => p.twin ? [p.sample, p.twin.sample] : [p.sample]));
  for (const p of candidates) {
    p.m *= scale;
    if (p.twin) p.twin.m *= scale;
  }
  return candidates;
}

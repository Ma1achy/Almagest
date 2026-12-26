import type { BirthDisc } from './birth-disc';
import { condensates } from './condensation';
import { lineKey, outside } from './fronts';
import { sourceShare } from './grains';
import type { Ingredients } from './ingredients';

// source: cumulative demand on the similarity profile. Each colder zone is a subset of the previous one.
export function supply(disc: BirthDisc, candidates: readonly Ingredients[]) {
  const demand = candidates.slice().sort((a, b) => a.formedAu - b.formedAu || a.parentKg - b.parentKg);
  let scale = 1;
  for (const phase of condensates) {
    const radiusAu = disc[lineKey(phase)];
    if (radiusAu >= disc.settlingAu) break;
    let needKg = 0;
    for (const p of demand) needKg += p.parentKg * sourceShare(disc, p.formedAu, p.delivered, phase);
    if (needKg) scale = Math.min(scale, disc.massKg * outside(disc, radiusAu) / needKg);
  }
  return scale;
}

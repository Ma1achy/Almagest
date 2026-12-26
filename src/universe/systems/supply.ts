import type { BirthDisc } from './birth-disc';
import type { Ingredients } from './ingredients';

// source: integral of the exponential similarity profile in birth-disc.ts.
// All candidates share the available parent mass. Ice can only be supplied by the mass beyond its front.
export function supply(disc: BirthDisc, candidates: readonly Ingredients[]) {
  const outsideKg = (radiusAu: number) => disc.massKg * (Math.exp(-radiusAu / disc.scaleAu) - Math.exp(-disc.settlingAu / disc.scaleAu));
  const demand = candidates.slice().sort((a, b) => a.formedAu - b.formedAu || a.parentKg - b.parentKg);
  let allKg = 0, waterKg = 0, coKg = 0;
  for (const candidate of demand) {
    allKg += candidate.parentKg;
    waterKg += candidate.parentKg * candidate.delivered;
    if (candidate.formedAu >= disc.coLineAu) coKg += candidate.parentKg;
  }
  const fraction = (needKg: number, radiusAu: number) => needKg ? Math.min(1, outsideKg(radiusAu) / needKg) : 1;
  return Math.min(fraction(allKg, disc.rockLineAu), fraction(waterKg, disc.waterLineAu), fraction(coKg, disc.coLineAu));
}

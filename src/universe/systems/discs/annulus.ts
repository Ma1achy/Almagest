import { totalMass } from '../../elements';
import type { BirthDisc } from '../orbits/birth-disc';
import { condensates } from '../orbits/condensation';
import { lineKey, outside } from './fronts';
import { grainsAt } from './grains';

export const canSupplyWaterIce = (disc: BirthDisc): boolean =>
  disc.waterLineAu < disc.settlingAu && totalMass(disc.water) > 0;

export function annulusSolids(disc: BirthDisc, innerAu: number, outerAu: number): { massKg: number; iceKg: number } {
  const fronts = condensates.map(phase => disc[lineKey(phase)])
    .filter(radiusAu => radiusAu > innerAu && radiusAu < outerAu).sort((a, b) => a - b);
  const waterShare = totalMass(disc.water);
  let massKg = 0, iceKg = 0, lowAu = innerAu;
  for (const highAu of [...fronts, outerAu]) {
    const parentKg = disc.massKg * (outside(disc, lowAu) - outside(disc, highAu));
    const { grains } = grainsAt(disc, (lowAu + highAu) / 2);
    massKg += parentKg * totalMass(grains);
    if (lowAu >= disc.waterLineAu) iceKg += parentKg * waterShare;
    lowAu = highAu;
  }
  return { massKg, iceKg };
}

import { atomicMassU, inventory, totalMass, type Atom, type Inventory } from '../../../../universe/elements';
import type { Mineral } from '../../../../core/physics/matter/substances/tables/minerals/light';
import { decay } from './laws';
import { LIQUID } from './world';

// source: ideal mineral formulae. Augite represented by its diopside end member.
const formulae = {
  halite: { Na: 1, Cl: 1 }, albite: { Na: 1, Al: 1, Si: 3, O: 8 },
  augite: { Ca: 1, Mg: 1, Si: 2, O: 6 }, forsterite: { Mg: 2, Si: 1, O: 4 },
  magnetite: { Fe: 3, O: 4 }, quartz: { Si: 1, O: 2 },
} satisfies Partial<Record<Mineral, Partial<Record<Atom, number>>>>;
export const phases = Object.keys(formulae) as (keyof typeof formulae)[];

export function crustOf(rock: Inventory) {
  const total = totalMass(rock);
  if (!total) return;
  const shares = inventory(e => rock[e] / total), left = { ...shares };
  const minerals = {} as Record<keyof typeof formulae, number>;
  for (const mineral of phases) {
    const need = Object.entries(formulae[mineral]) as [Atom, number][];
    const units = Math.min(...need.map(([e, count]) => left[e] / (atomicMassU[e] * count)));
    minerals[mineral] = 0;
    for (const [e, count] of need) {
      const mass = Math.min(left[e], units * count * atomicMassU[e]);
      minerals[mineral] += mass;
      left[e] -= mass;
    }
  }
  return { shares, minerals, unassigned: totalMass(left) };
}

// source: White & Blum relative decay rate, Mg and Ca supply per unit mass of weathered parent rock
export function nutrients(shares: Inventory, temperatureK: number, runoffMYr: number) {
  const rate = decay(temperatureK, runoffMYr, LIQUID.water);
  return { magnesium: rate * shares.Mg, calcium: rate * shares.Ca };
}

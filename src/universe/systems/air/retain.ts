import { elements, emptyInventory, totalMass } from '../../elements';
import { radiusOf, solid } from '../bodies';
import { escapedShare } from './escape';
import type { Ingredients } from '../discs/ingredients';
import { partition } from '../orbits/partition';

export function retain(sample: Ingredients, massEarth: number, fluxEarth: number, bareK: number, ageGyr: number) {
  const { sort, small, formedAu, delivered, initialGas, grains, gas: vapour } = sample;
  const initialSolid = 1 - initialGas, solidEarth = massEarth * initialSolid;
  const radiusEarth = solid(solidEarth, sample.iron, sample.water);
  const parts = partition(sample, solidEarth, radiusEarth, bareK);
  const { released, core, mantle, crust } = parts;
  const remaining = 1 - totalMass(released);
  // source: escape.ts. Excess volatiles entrained in the nebular envelope leave in the same
  // proportion as that envelope. Without one, unbound surplus escapes during assembly.
  const radius = initialGas && radiusOf(massEarth, sample.iron, sample.water, initialGas, fluxEarth, bareK, ageGyr);
  const escaped = initialGas ? Math.min(1, escapedShare(massEarth, radius, fluxEarth, ageGyr) / initialGas) : 1;
  const mobile = initialGas + initialSolid * (1 - remaining);
  const lost = mobile * escaped, kept = 1 - lost;
  // source: bodies.radiusOf uses only the light nebular gas for the H/He radius law.
  const gas = initialGas * (1 - escaped) / kept;
  const solidScale = initialSolid / kept;
  const envelope = emptyInventory(), bulk = emptyInventory();
  const lostPerKg = emptyInventory(), gatheredPerKg = emptyInventory();
  for (const e of elements) {
    const gasPerKg = vapour[e] * initialGas / kept;
    const mobilePerKg = gasPerKg + released[e] * solidScale;
    gatheredPerKg[e] = grains[e] * solidScale + gasPerKg;
    lostPerKg[e] = mobilePerKg * escaped;
    envelope[e] = mobilePerKg * (1 - escaped);
    core[e] *= solidScale;
    crust[e] *= solidScale;
    mantle[e] *= solidScale;
    bulk[e] = core[e] + mantle[e] + crust[e] + envelope[e];
  }
  const iron = grains.Fe / remaining, water = sample.water / remaining, co = parts.co / remaining;
  return { sort, small, formedAu, delivered, iron, water, co, rock: 1 - iron - water - co,
    gas, lost, elements: bulk, lostPerKg, gatheredPerKg, core, mantle, crust, envelope };
}

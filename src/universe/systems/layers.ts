import { atmosphere } from './atmosphere';
import { seawater } from './seawater';
import { atomicMassU as atom, inventory } from '../elements';
import { waterHydrogen } from './condensation';
import type { Body } from './record';
import { seaAir } from './sea-air';
import type { Ingredients, retain } from './ingredients';

export const layers = ['core', 'mantle', 'crust', 'sea', 'air'] as const;
export type Layer = typeof layers[number];

// source: Goldschmidt affinities, terrestrial Fe and Ni metal fractions and crustal enrichment
// rounded from bulk silicate Earth vs bulk Earth (McDonough, from memory). S follows sulphide.
const metal = { Fe: .85, Ni: .95, S: .9 } as const;
// source: model prior for mobile chloride, order 1% of bulk in the crustal cycle (terrestrial ocean vs chondrites)
const surface = { Cl: .01, Na: .06, Li: .06, Al: .02, Ca: .01, Si: .006, Fe: .004, Mg: .001 } as const;

export function differentiate(body: Body, mix: ReturnType<typeof retain>, sample: Ingredients, ageGyr: number,
  past: { world: number; light: number }) {
  const { elements: bulk, gas } = mix;
  const climate = body.make === 'sea' ? seaAir(past, ageGyr) : undefined;
  const { air, pressurePa, gases } = atmosphere(body, bulk, gas, sample.gas, climate?.gases);
  const solid = inventory(e => Math.max(0, bulk[e] - air[e]));
  const sea = inventory(() => 0);
  if (body.make === 'sea') {
    const water = Math.min(mix.water * (1 - gas), solid.H / waterHydrogen, solid.O / (1 - waterHydrogen));
    sea.H = water * waterHydrogen;
    sea.O = water * (1 - waterHydrogen);
  }
  const core = inventory(e => e in metal ? solid[e] * metal[e as keyof typeof metal] : 0);
  const crust = inventory(e => e in surface ? (solid[e] - core[e]) * surface[e as keyof typeof surface] : 0);
  const oxide = crust.Si * 2 / atom.Si + 1.5 * crust.Al / atom.Al + crust.Mg / atom.Mg + crust.Fe / atom.Fe
    + crust.Ca / atom.Ca + .5 * (crust.Na / atom.Na + crust.Li / atom.Li);
  crust.O = Math.min(Math.max(0, solid.O - sea.O), oxide * atom.O);
  const mantle = inventory(e => Math.max(0, solid[e] - core[e] - crust[e] - sea[e]));
  const ocean = seawater(sea, crust, mantle, gases, pressurePa, body.warmth, ageGyr);
  const layers = ocean ? { core, mantle: ocean.mantle, crust: ocean.crust, sea: ocean.sea, air } : { core, mantle, crust, sea, air };
  return { ...mix, layers, gases, climate, pressurePa, solution: ocean?.solution };
}
export type PlanetMix = ReturnType<typeof differentiate>;

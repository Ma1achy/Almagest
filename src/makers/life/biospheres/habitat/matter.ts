import { sat, smooth } from '../../../land/terrain-processes/noise';
import type { PlaceConditions } from './conditions';
import type { SpeciesRecord } from '../record';

export const ELEMENTS = ['C', 'N', 'P'] as const;
type LifeElement = typeof ELEMENTS[number];
export type Matter = Readonly<Record<LifeElement, number>>;
export const NO_MATTER: Matter = { C: 0, N: 0, P: 0 };
export const plus = (a: Matter, b: Matter, times = 1): Matter => ({ C: a.C + times * b.C, N: a.N + times * b.N, P: a.P + times * b.P });

// source: grams for one gram of carbon: Redfield 1963 for plankton (106:16:1 atoms), Elser and others 2000 for leaves, McGroddy and others 2004 for wood, Cleveland & Liptzin 2007 for microbes, Sterner & Elser 2002 for animals
const BODIES = {
  plankton: { C: 1, N: 1 / 5.7, P: 1 / 41 }, leaf: { C: 1, N: 1 / 30, P: 1 / 400 }, wood: { C: 1, N: 1 / 90, P: 1 / 1200 },
  microbe: { C: 1, N: 1 / 7.4, P: 1 / 23 }, animal: { C: 1, N: 1 / 5, P: 1 / 35 },
} satisfies Record<string, Matter>;

export const isTall = (species: SpeciesRecord): boolean => species.role === 'producer' && species.body.heightM.value >= 3 && species.media.feeds.water < 0.95;
export function bodyOfOneGram(species: SpeciesRecord): Matter {
  if (species.role === 'decomposer') return BODIES.microbe;
  if (species.role !== 'producer') return BODIES.animal;
  return species.media.feeds.water > 0.95 ? BODIES.plankton : isTall(species) ? BODIES.wood : BODIES.leaf;
}

interface Uptake { readonly taken: number; readonly grown: number }
// source: Humphreys 1979, growth over what is taken in: some 2.5 % in animals of steady warmth, 25 % in others; Hungate 1966 and Begon, Harper & Townsend 1996 for the share taken in of plants (0.45, wood 0.2), flesh (0.8) and dead matter (0.3)
const GROWTH = { endotherm: 0.025, ectotherm: 0.25 }, TAKEN = { leaf: 0.45, wood: 0.2, flesh: 0.8, dead: 0.3 };
// source: Manzoni and others 2012, microbes keep some 30 % of the carbon that they take
const MICROBE_GROWTH = 0.3;

// source: PRIOR, a body lets go at least some 30 % of the nitrogen and phosphorus that it takes in
const KEPT = 0.7;

export function uptakeOf(eater: SpeciesRecord, food: Matter, from: 'leaf' | 'wood' | 'flesh' | 'dead'): Uptake {
  const microbe = eater.role === 'decomposer', taken = microbe ? 1 : TAKEN[from], own = bodyOfOneGram(eater);
  const best = microbe ? MICROBE_GROWTH : eater.coat.tags.includes('endotherm') ? GROWTH.endotherm : GROWTH.ectotherm;
  return { taken, grown: Math.min(taken * best, KEPT * taken * food.N / own.N, KEPT * taken * food.P / own.P) };
}

// source: PRIOR: peat keeps some 10 % of what falls on ground that stays under water (Clymo 1984), other ground next to nothing; sea floors bury 0.5 % under deep and 10 % under shallow water, more without oxygen (Burdige 2007)
export function buriedShare(face: PlaceConditions): number {
  if (face.depthM > 0) return Math.min(0.3, (0.005 + 0.1 * smooth(1500, 50, face.depthM)) * (1 + 2 * smooth(0.05, 0, face.oxygenShare)));
  return 0.1 * smooth(0.82, 0.97, face.wetness) * sat(1 - face.slope / 0.1);
}

import type { MaterialRow } from '../../../core/physics/matter/types';
import { MIXTURES, type Lies, type Mixture } from '../../../core/physics/matter/substances/tables/mixtures';
import { made } from './mixture';

// source: cloud/land-kinds matter.ts (rock, earth, turf) and lands/springs.ts (sinter, mats): roughness, height of bumps and size of pieces in metres.
const LYING: Record<Lies, (id: Mixture) => MaterialRow> = {
  rock: id => made('crystal', { of: [[id, 1]], rough: .7, relief: .012, piece: [.0012, 0, 0, 0], own: [.04, .006, .12, .12, .5] }),
  crust: id => made('crystal', { of: [[id, 1]], rough: .6, relief: .006, piece: [.0045, 0, 0, 0], own: [.02, .004, .1, .08, .5] }),
  mat: id => made('crystal', { of: [[id, 1]], rough: .35, relief: .0065, piece: [.0022, 0, 0, 0], own: [0, .002, .3, .1, .5] }),
  ice: id => made('crystal', { of: [[id, 1]], rough: .5, relief: .014, piece: [.002, 0, 0, 0], own: [0, .003, .4, .05, .7] }),
  earth: id => made('grains', { of: [[id, 1], ['', 0], ['', 0], [id, 0]], rough: .9, relief: .02, piece: [.02, .008, .012, 0], own: [.5, .25, .4, .14, 0, 0, .3] }),
  growth: id => made('grains', { of: [[id, 1], ['', 0], ['', 0], [id, 0]], rough: .9, relief: .06, piece: [.05, .03, .02, 0], own: [.5, .3, .6, .22, 0, 0, .3] }),
};
export const mixtureRecipe = (name: Mixture): MaterialRow => LYING[MIXTURES[name].lies](name);

/** Every substance of the engine, once. A row number is a place in this list: add at the end, never reorder. */
import { reflectance } from '../../photometric/body/land/spectra';
import { absorb, type Pigment } from './pigment';
import { hairSubstance } from '../../fauna/fur';
import type { Substance } from './types';

const UM = [0.35, 0.42, 0.48, 0.55, 0.62, 0.68, 0.75, 0.86, 1.03, 1.25, 1.65, 2.2, 5];
/** Three numbers in the visible, as the building tools had them, the red one held on to 2.2 um; beyond 8 um few such things send anything back. */
const three = (red: number, green: number, blue: number) => ({ um: [0.38, 0.46, 0.55, 0.61, 2.2, 8], sent: [0.8 * blue, blue, green, red, red, 0.06] }), BUILDINGS = 'architecture/matter.ts (cloud/architecture 3b760193d): typed in as a likely value, not measured.';

/** A leaf is this thick, m; its pigments are given for the area of one. */
export const LEAF_M = 2e-4;
/**
 * A leaf by its pigments up to 0.75 um; beyond, where pigments take nothing, water does (typed from memory of leaf spectra). Loss and scatter say what one leaf of LEAF_M
 * sends back and lets through; `sent` is a pile of them, as moss is or a heap.
 */
const LEAF_UM = [...Array.from({ length: 19 }, (_, i) => 0.39 + 0.02 * i), 0.8, 1.3, 1.45, 1.65, 1.94, 2.2, 2.7, 8], WATER = [0.01, 0.03, 0.75, 0.3, 2.2, 0.95, 6, 9];
const leaf = (p: Pigment) => {
  const S = p.body ?? 0.6, K = LEAF_UM.map((um, i) => um < 0.76 ? absorb(p, 1000 * um) * 2.85 : WATER[i - 19]!);
  return { um: LEAF_UM, sent: K.map(k => { const a = 1 + k / S; return a - Math.sqrt(a * a - 1); }), lossPerM: K.map(k => k / LEAF_M), scatterPerM: S / LEAF_M };
};
const LEAVES = 'engine/matter/pigment.ts up to 0.75 um; beyond it the water in it, typed from memory.', PLANTS = 'living-ground/species.ts (cloud/living-places adea8756b): typed in as a likely value, not measured.';
const HAIR = 'fauna/fur.ts: absorption by pigment typed from memory, its strength in a coat ours.', BEASTS = 'animals-2/coats/red-deer.coat (cloud/animals-2 540087f4c): typed in as a likely value in the visible, beyond it from memory of wet tissue.';
const CRAFT_UM = [0.35, 0.47, 0.55, 0.64, 0.85, 1.65, 2.2, 10.6], CRAFT = 'space-builders/src/mats.rs (cloud/space-stations 1352827d9): round values typed from memory.';
const METAL_UM = [0.35, 0.45, 0.55, 0.65, 0.85, 1.65, 2.2, 10.6], METALS = 'Complex index, typed from memory of the usual tables.';
export const SUBSTANCES: readonly Substance[] = [
  { id: 'grey', um: [0.1], sent: [0.2], index: 1.5, inertia: 1000, source: 'Made up: one even grey for things without a material yet.', measured: false },
  { id: 'basalt', um: UM, sent: UM.map(um => reflectance('basalt', um)), index: 1.6, inertia: 2000, source: 'body/land/spectra.ts, whose numbers were typed from memory.', measured: false },
  { id: 'fired clay', ...three(0.265, 0.112, 0.068), index: 1.55, inertia: 1100, source: BUILDINGS, measured: false },
  { id: 'lime mortar', ...three(0.31, 0.275, 0.215), index: 1.5, inertia: 1000, source: BUILDINGS, measured: false },
  { id: 'weathered wood', ...three(0.105, 0.075, 0.05), index: 1.5, inertia: 400, source: BUILDINGS, measured: false },
  { id: 'window glass', um: [0.38, 5, 8], sent: [0.004, 0.004, 0], index: 1.52, inertia: 1300, source: 'Index of soda-lime glass. What lies behind it is not drawn: it sends back next to nothing.', measured: false },
  { id: 'oak leaf', ...leaf({ chl: 46, car: 11, ant: 1, brown: 0.02 }), index: 1.42, inertia: 600, source: LEAVES, measured: false },
  { id: 'fern leaf', ...leaf({ chl: 38, car: 10, ant: 0, brown: 0.01 }), index: 1.42, inertia: 600, source: LEAVES, measured: false },
  { id: 'oak bark', ...three(0.2, 0.175, 0.14), index: 1.5, inertia: 400, source: PLANTS, measured: false },
  { id: 'oak furrow', ...three(0.045, 0.036, 0.028), index: 1.5, inertia: 400, source: PLANTS, measured: false },
  { id: 'bark crust', ...three(0.25, 0.25, 0.2), index: 1.5, inertia: 400, source: PLANTS, measured: false },
  { id: 'moss', ...leaf({ chl: 34, car: 11, ant: 0, brown: 0.03 }), index: 1.42, inertia: 600, source: LEAVES, measured: false },
  // Of made things: paints, films and metals. As the makers of stations and ships had them (space-builders/src/mats.rs and spacecraft/src/mats.rs), who typed round values from memory; the metals' indices likewise.
  { id: 'glass cloth', um: CRAFT_UM, sent: [0.35, 0.74, 0.78, 0.79, 0.8, 0.72, 0.6, 0.12], index: 1.42, inertia: 200, source: CRAFT, measured: false },
  { id: 'zinc paint', um: CRAFT_UM, sent: [0.12, 0.76, 0.82, 0.84, 0.85, 0.72, 0.5, 0.09], index: 1.5, inertia: 1000, source: CRAFT, measured: false },
  { id: 'oxide coat', um: CRAFT_UM, sent: [0.2, 0.24, 0.24, 0.24, 0.24, 0.3, 0.32, 0.2], index: 1.6, inertia: 3000, source: CRAFT, measured: false },
  { id: 'solar cell', um: CRAFT_UM, sent: [0.03, 0.015, 0.01, 0.01, 0.03, 0.22, 0.22, 0.12], index: 1.5, inertia: 1000, source: CRAFT, measured: false },
  { id: 'amber film', um: CRAFT_UM, sent: [0.03, 0.06, 0.22, 0.42, 0.5, 0.5, 0.45, 0.2], index: 1.55, inertia: 300, source: CRAFT, measured: false },
  { id: 'carbon', um: CRAFT_UM, sent: [0.03, 0.03, 0.03, 0.03, 0.04, 0.05, 0.06, 0.06], index: 1.5, inertia: 1000, source: CRAFT, measured: false },
  { id: 'grey rubber', um: CRAFT_UM, sent: [0.06, 0.07, 0.075, 0.08, 0.1, 0.1, 0.1, 0.07], index: 1.5, inertia: 600, source: CRAFT, measured: false },
  { id: 'yellow paint', um: CRAFT_UM, sent: [0.04, 0.06, 0.42, 0.62, 0.68, 0.6, 0.4, 0.1], index: 1.5, inertia: 1000, source: CRAFT, measured: false },
  { id: 'aluminium', um: METAL_UM, sent: [0], metal: { n: [0.4, 0.62, 0.96, 1.47, 2.7, 1.4, 2.4, 26], k: [4.4, 5.5, 6.7, 7.8, 8.4, 16, 21, 90] }, index: 1, inertia: 2.4e4, source: METALS, measured: false },
  { id: 'steel', um: METAL_UM, sent: [0], metal: { n: [1.7, 2.3, 2.9, 3, 3.1, 3.6, 4.1, 11], k: [2.7, 2.9, 3.1, 3.4, 4.3, 6.5, 8, 28] }, index: 1, inertia: 8e3, source: METALS, measured: false },
  { id: 'gold', um: METAL_UM, sent: [0], metal: { n: [1.7, 1.38, 0.42, 0.17, 0.17, 0.5, 0.9, 12], k: [1.85, 1.92, 2.5, 3.15, 5.4, 11, 15, 69] }, index: 1, inertia: 2.8e4, source: METALS, measured: false },
  // Of animals (src/fauna).
  { id: 'pale hair', ...hairSubstance('pale'), index: 1.55, inertia: 150, source: HAIR, measured: false },
  { id: 'red hair', ...hairSubstance('red'), index: 1.55, inertia: 150, source: HAIR, measured: false },
  { id: 'dark hair', ...hairSubstance('dark'), index: 1.55, inertia: 150, source: HAIR, measured: false },
  { id: 'dark hide', um: [0.46, 0.55, 0.64, 1.2, 1.9, 8], sent: [0.02, 0.021, 0.024, 0.25, 0.05, 0.04], index: 1.42, inertia: 1100, source: BEASTS, measured: false },
  { id: 'horn', um: [0.46, 0.55, 0.64, 1.2, 1.9, 8], sent: [0.032, 0.038, 0.045, 0.3, 0.1, 0.05], index: 1.54, inertia: 700, source: BEASTS, measured: false },
  { id: 'antler', um: [0.46, 0.55, 0.64, 1.2, 1.9, 8], sent: [0.058, 0.105, 0.17, 0.4, 0.15, 0.05], index: 1.55, inertia: 900, source: BEASTS, measured: false },
];

const rows = new Map(SUBSTANCES.map((s, i) => [s.id, i]));
if (rows.size !== SUBSTANCES.length) throw new Error('Two substances of one name');
export function substance(id: string): number {
  const row = rows.get(id);
  if (row === undefined) throw new Error(`No substance '${id}'`);
  return row;
}

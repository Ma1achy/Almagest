/** Every substance of the engine, once. A row number is a place in this list: add at the end, never reorder. */
import { reflectance } from '../../photometric/body/land/spectra';
import { slab, type Pigment } from './pigment';
import type { Substance } from './types';

const UM = [0.35, 0.42, 0.48, 0.55, 0.62, 0.68, 0.75, 0.86, 1.03, 1.25, 1.65, 2.2, 5];
/** Three numbers in the visible, as the building tools had them, the red one held on to 2.2 um; beyond 8 um few such things send anything back. */
const three = (red: number, green: number, blue: number) => ({ um: [0.38, 0.46, 0.55, 0.61, 2.2, 8], sent: [0.8 * blue, blue, green, red, red, 0.06] }), BUILDINGS = 'architecture/matter.ts (cloud/architecture 3b760193d): typed in as a likely value, not measured.';

/** A leaf by its pigments up to 0.75 um; beyond, where pigments take nothing, cell walls send light back and water takes it (typed from memory of leaf spectra). */
const VIS = Array.from({ length: 19 }, (_, i) => 0.39 + 0.02 * i), leaf = (p: Pigment) => ({ um: [...VIS, 0.8, 1.3, 1.45, 1.65, 1.94, 2.2, 2.7, 8], sent: [...VIS.map(um => slab(p, 1000 * um)[0] + 0.012), 0.47, 0.44, 0.2, 0.31, 0.08, 0.16, 0.04, 0.03] });
const LEAVES = 'engine/matter/pigment.ts up to 0.75 um; beyond it typed from memory. What goes through a leaf is not drawn yet.', PLANTS = 'living-ground/species.ts (cloud/living-places adea8756b): typed in as a likely value, not measured.';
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
];

const rows = new Map(SUBSTANCES.map((s, i) => [s.id, i]));
if (rows.size !== SUBSTANCES.length) throw new Error('Two substances of one name');
export function substance(id: string): number {
  const row = rows.get(id);
  if (row === undefined) throw new Error(`No substance '${id}'`);
  return row;
}

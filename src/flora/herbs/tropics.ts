/**
 * Small plants of hot land, as records of the shared maker (herbs.ts `herb`), and what they want: for generated worlds (../sites/grown.ts). The old table (wants.ts) has four plants for wet heat, none for its open
 * ground, and is read by places whose look is accepted: it stays as it is.
 *
 * Warmth is the mean of the year, C. Known from the Earth (PRIOR, from textbooks in memory): lowland rain forest stands at 24 to 28, savanna and pasture at 22 to 30; grasses of hot land work best at 30 to 40 and
 * need light; ferns and large-leaved herbs of the forest floor at 20 to 32. Means over 30 are rare there, so how much is left at 32 and above is OUR reading: some half of the best.
 */
import type { LeafSpec } from '../leaf';
import { type Herb, type Want, herb } from './herbs';
import { PLANTS } from './plants';

const W = (n: number, wet: [number, number], light: [number, number], T: [number, number], patch: number, s?: number): Want => ({ n, wet, light, T, patch, s });
const SUN: [number, number] = [1, 0.3], HALF: [number, number] = [0.5, 0.35], DIM: [number, number] = [0.14, 0.3], blade = (L: number, w: number, o: Partial<LeafSpec> = {}): LeafSpec => ({ shape: 'lance', L, W: w, fold: 0.25, curl: 0.45, ...o });
const petal = (L: number, w: number, open: number, curl: number, o: Partial<NonNullable<Herb['bloom']>['p']> = {}) => ({ L, W: w, open, curl, ...o });
export const TROPICS: Record<string, Herb> = {
  // Open ground: a creeping turf, bunch grasses of dry and of moist land, and tall cane by the water.
  'mat-grass': { sit: 'spiral', n: 9, leaf: blade(0.075, 0.0055, { fold: 0.4 }), stems: 9, H: [0.12, 0.26], r: 0.0010, lean: 1.25, bend: 0.35, top: 0.8, set: 'none', want: W(15, [0.66, 0.24], [1, 0.45], [28, 8], 3, 1.1) },
  'bunch-grass': { sit: 'tuft', n: 70, leaf: { shape: 'linear', L: 0.62, W: 0.0052 }, g: 'pale', stems: 5, H: [0.7, 1.15], r: 0.0016, lean: 0.4, bend: 0.35, set: 'spike', many: 34, from: 0.72, bloom: { n: 1, p: petal(0.010, 0.0016, 0.5, 0.1) }, c: [0.42, 0.30, 0.18], want: W(5.5, [0.46, 0.22], SUN, [28, 8], 5) },
  'spear-grass': { sit: 'tuft', n: 60, leaf: { shape: 'linear', L: 0.5, W: 0.0036 }, g: 'straw', stems: 6, H: [0.6, 1.0], r: 0.0013, lean: 0.35, bend: 0.3, set: 'spike', many: 26, from: 0.7, bloom: { n: 1, p: petal(0.012, 0.0011, 0.4, 0.1) }, c: [0.50, 0.40, 0.24], want: W(5, [0.26, 0.14], SUN, [28, 8], 5) },
  'cane-grass': { sit: 'spiral', n: 13, leaf: blade(0.62, 0.020, { curl: 1.0, fold: 0.35 }), stems: 7, H: [1.2, 2.1], r: 0.0060, lean: 0.3, bend: 0.25, top: 0.8, set: 'spike', many: 60, from: 0.86, bloom: { n: 1, p: petal(0.016, 0.0014, 0.5, 0.1) }, c: [0.52, 0.42, 0.30], want: W(0.7, [0.84, 0.16], [1, 0.4], [28, 7], 8) },
  // Herbs of clearings and young wood.
  touchwort: { sit: 'spiral', n: 16, leaf: { shape: 'ovate', L: 0.075, W: 0.030, stalk: 0.3, curl: 0.4, fold: 0.25 }, stems: 5, H: [0.3, 0.6], r: 0.0030, lean: 0.5, bend: 0.4, top: 0.6, set: 'spray', many: 4, from: 0.6, bloom: { n: 5, p: petal(0.016, 0.010, 1.2, 0.2) }, c: [0.60, 0.13, 0.24], want: W(2.2, [0.76, 0.2], [0.85, 0.4], [27, 7], 4) },
  'running-bell': { sit: 'spiral', n: 12, leaf: { shape: 'heart', L: 0.075, W: 0.034, stalk: 0.7, curl: 0.4, fold: 0.2 }, stems: 6, H: [0.5, 1.0], r: 0.0018, lean: 1.38, bend: 0.3, top: 0.7, set: 'spray', many: 3, from: 0.5, bloom: { n: 5, p: petal(0.030, 0.016, 0.9, 0.35, { wide: 0.75 }) }, c: [0.34, 0.16, 0.52], want: W(1.8, [0.64, 0.24], SUN, [27, 7], 5) },
  'sword-fern': { sit: 'rosette', n: 15, leaf: { shape: 'feather', L: 0.58, W: 0.085, pairs: 26, deep: 0.95, curl: 0.9, fold: 0.1 }, lift: 0.95, stems: 0, H: [0.1, 0.2], r: 0.002, set: 'none', want: W(1.8, [0.8, 0.2], HALF, [25, 7], 4) },
  // The floor of the wood.
  'ear-leaf': { sit: 'rosette', n: 7, leaf: { shape: 'heart', L: 0.46, W: 0.19, stalk: 1.3, curl: 0.6, fold: 0.2 }, g: 'dark', lift: 1.15, stems: 0, H: [0.1, 0.2], r: 0.006, set: 'none', want: W(0.5, [0.92, 0.13], HALF, [26, 7], 5) },
  'prayer-leaf': { sit: 'rosette', n: 10, leaf: { shape: 'ovate', L: 0.27, W: 0.066, stalk: 0.7, curl: 0.4, fold: 0.15 }, g: 'dark', lift: 0.95, stems: 0, H: [0.1, 0.2], r: 0.003, set: 'none', want: W(1.3, [0.82, 0.17], DIM, [26, 6], 4) },
  'floor-creeper': { sit: 'pairs', n: 10, leaf: { shape: 'heart', L: 0.085, W: 0.036, stalk: 0.5, curl: 0.35, fold: 0.15 }, g: 'dark', stems: 5, H: [0.35, 0.7], r: 0.0016, lean: 1.45, bend: 0.2, set: 'none', want: W(3.2, [0.8, 0.2], [0.25, 0.4], [26, 7], 4) },
  // Young of the trees above: a wand with a few leaves as large as theirs.
  'wood-seedling': { sit: 'spiral', n: 7, leaf: { shape: 'ovate', L: 0.15, W: 0.052, stalk: 0.25, curl: 0.5, fold: 0.2 }, stems: 1, H: [0.25, 0.75], r: 0.0035, lean: 0.12, bend: 0.15, top: 0.9, set: 'none', want: W(1.4, [0.74, 0.26], [0.3, 0.45], [26, 8], 3) },
};
for (const [k, h] of Object.entries(TROPICS)) PLANTS[k] = herb(k, h);
/** What these want, and the four of the old table as they bear heat on the Earth: they stand in lowlands of 27 C without harm. */
export const WARM_WANTS: Readonly<Record<string, Want>> = { ...Object.fromEntries(Object.entries(TROPICS).map(([k, h]) => [k, h.want])),
  heliconia: W(0.16, [0.82, 0.16], [0.45, 0.38], [26, 6], 6), philodendron: W(0.7, [0.85, 0.17], [0.15, 0.36], [26, 6], 4), ginger: W(0.4, [0.84, 0.16], [0.25, 0.36], [26, 6], 5), begonia: W(1.6, [0.88, 0.13], [0.12, 0.28], [23, 5.5], 3) };

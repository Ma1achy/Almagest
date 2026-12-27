// The old maker's own text (cloud/living-places adea8756b, photoreal/tools/objects/terrain/forest.ts): only where it imports from is changed, and only `stand` is here. Do not edit; ask it from outside.
import { sat, smooth } from '../growth/kit';
import { flat } from '../../land/terrain/noise';
const COST = { noise: 0 };
/** Density with clearings of every size (area falls with size, none favoured), thinner on steep and on dry ground. d: 0..1 from the map. */
export function stand(d: number, x: number, y: number, slope: number, seed: number, fp: number): number {
  if (d <= 0.004) return 0; let v = 0; for (let l = 640, a = 0.42, k = 0; k < 6 && l > 2 * fp; k++, l *= 0.41, a *= 0.8) { COST.noise++; v += a * flat(x / l, y / l, seed + k); }
  return sat(d * 1.12 + (0.52 * v) * (1 - Math.abs(2 * d - 1) * 0.55)) * smooth(1.9, 0.9, slope) * smooth(0, 0.12, d);
}

// source: cloud/living-places adea8756b terrain/forest.ts
import { sat, smooth } from '../growth/kit';
import { flat } from '../../../land/terrain-processes/terrain/noise';
const COST = { noise: 0 };
export function stand(density01: number, xM: number, yM: number, slope: number, seed: number, footprintM: number): number {
  if (density01 <= 0.004) return 0;
  let v = 0;
  for (let l = 640, a = 0.42, k = 0; k < 6 && l > 2 * footprintM; k++, l *= 0.41, a *= 0.8) {
    COST.noise++;
    v += a * flat(xM / l, yM / l, seed + k);
  }
  return sat(density01 * 1.12 + 0.52 * v * (1 - Math.abs(2 * density01 - 1) * 0.55))
    * smooth(1.9, 0.9, slope)
    * smooth(0, 0.12, density01);
}

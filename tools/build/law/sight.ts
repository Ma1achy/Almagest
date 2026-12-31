// What stands for core/physics/light/filters/visible.ts while the laws are written for the chip: their stuffs are seen at three
// wavelengths, from which any visible channel of a picture is made, and not in the colours of a screen.
import { VISIBLE } from '../../../src/core/physics/light/filters/visible';
import { LAW_UM } from '../../../src/makers/land/terrain/patterns/sight';

export { VISIBLE };
export function eye(): Float64Array {
  const n = VISIBLE.length, weights = new Float64Array(3 * n);
  LAW_UM.forEach((um, k) => {
    const above = VISIBLE.findIndex(at => at >= um), part = (um - VISIBLE[above - 1]!) / (VISIBLE[above]! - VISIBLE[above - 1]!);
    weights[k * n + above - 1] = 1 - part;
    weights[k * n + above] = part;
  });
  return weights;
}

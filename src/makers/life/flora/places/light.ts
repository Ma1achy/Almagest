import type { Vector3 } from '../growth/kit';
import { rec709Luma } from '../../../../core/physics/light/srgb.twin';
import { observer as eye, xyzToRgb as rgb } from '../../../../core/physics/light/cie';
import { planckWeightNm as planck } from '../../../../core/physics/light/colour/pigment';
export { eye, leafColour, season, slab, colour, type Pigment } from '../../../../core/physics/light/colour/pigment';

export function starColour(starK: number, bright = 20): Vector3 {
  const s: Vector3 = [0, 0, 0], w: Vector3 = [0, 0, 0];
  for (let l = 395; l <= 720; l += 5) {
    const e = eye(l);
    for (let i = 0; i < 3; i++) {
      s[i]! += e[i]! * planck(l, starK);
      w[i]! += e[i]! * planck(l, 5800);
    }
  }
  const a = rgb(s), b = rgb(w);
  const q = [a[0] / b[0], a[1] / b[1], a[2] / b[2]];
  const y = rec709Luma(q);
  return [bright * Math.max(q[0]! / y, 0.01), bright * Math.max(q[1]! / y, 0.01), bright * Math.max(q[2]! / y, 0.01)];
}

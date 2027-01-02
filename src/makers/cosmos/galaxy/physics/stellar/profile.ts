import * as det from '../../../../../core/math/det';
import { SCENE_RD } from '../../../../../core/physics/dynamics/units';
import type { ProceduralGalaxyParams } from '../../types';

export function stellarProfile(p: ProceduralGalaxyParams) {
  const h = Math.max(.01, p.thick), q = Math.max(.1, p.bulgeFlat);
  const s = Math.max(.06, p.bulgeSize) / Math.sqrt(2 * Math.LN2);
  const discVolume = 4 * Math.PI * h * (SCENE_RD * SCENE_RD), bulgeVolume = det.pow((2 * Math.PI), 1.5) * q * det.whole(s, 3);
  return (x: number, y: number, z: number, radius = det.hypot(x, y)) => {
    const disc = det.exp(-radius / SCENE_RD - Math.abs(z) / h) / discVolume;
    const bulge = det.exp(-.5 * (x * x + y * y + det.whole((z / q), 2)) / (s * s)) / bulgeVolume;
    return (1 - p.bulge) * disc + p.bulge * bulge;
  };
}

import { SCENE_RD } from '../../../../core/physics/dynamics/dynamics-units';
import type { ProceduralGalaxyParams } from '../../types';

export function stellarProfile(p: ProceduralGalaxyParams) {
  const h = Math.max(.01, p.thick), q = Math.max(.1, p.bulgeFlat);
  const s = Math.max(.06, p.bulgeSize) / Math.sqrt(2 * Math.LN2);
  const discVolume = 4 * Math.PI * h * SCENE_RD ** 2, bulgeVolume = (2 * Math.PI) ** 1.5 * q * s ** 3;
  return (x: number, y: number, z: number, radius = Math.hypot(x, y)) => {
    const disc = Math.exp(-radius / SCENE_RD - Math.abs(z) / h) / discVolume;
    const bulge = Math.exp(-.5 * (x * x + y * y + (z / q) ** 2) / s ** 2) / bulgeVolume;
    return (1 - p.bulge) * disc + p.bulge * bulge;
  };
}

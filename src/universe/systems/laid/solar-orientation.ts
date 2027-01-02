import { galacticDirection, toGalactic, toEquatorial } from '../../../core/physics/frames/sky';
import { cross, unit, type Vector3 } from '../../../core/math/vec';

function intoGalaxy(lonDeg: number, latDeg: number): Vector3 {
  const { lDeg, bDeg } = toGalactic(toEquatorial({ lonDeg, latDeg }, 0));
  return galacticDirection(lDeg, bDeg);
}

const x = unit(intoGalaxy(0, 0));
const z = unit(intoGalaxy(0, 90));
export const SOLAR_ORIENTATION = [x, unit(cross(z, x)), z] as const;

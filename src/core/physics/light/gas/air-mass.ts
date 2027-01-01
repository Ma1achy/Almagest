import { pow, sin } from '../../../math/det';

type AirMasses = number;
const DEG = Math.PI / 180;
// source: Kasten and Young 1989; below the horizon it is the horizon's
export function airMass(altDeg: number): AirMasses {
  const a = Math.max(0, altDeg);
  return 1 / (sin(a * DEG) + .50572 * pow(a + 6.07995, -1.6364));
}

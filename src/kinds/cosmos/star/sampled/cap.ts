import { cross, unit } from '../../../../core/math/vec';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { clamp } from '../../../../universe/systems/chance';

const capSr = (radiusRad: number) => 1 - Math.cos(Math.min(Math.PI, radiusRad));

function lensShare(small: number, large: number, apart: number): number {
  if (apart >= small + large) return 0;
  if (apart <= large - small) return 1;
  const a = Math.acos(clamp((apart * apart + small * small - large * large) / (2 * apart * small), -1, 1));
  const b = Math.acos(clamp((apart * apart + large * large - small * small) / (2 * apart * large), -1, 1));
  const root = Math.sqrt(Math.max(0, (-apart + small + large) * (apart + small - large) * (apart - small + large) * (apart + small + large)));
  return clamp((small * small * a + large * large * b - root / 2) / (Math.PI * small * small), 0, 1);
}

export function capShare(cellRad: number, discRad: number, apartRad: number): number {
  if (discRad <= 0) return 0;
  if (cellRad <= 0) return apartRad < discRad ? 1 : 0;
  const small = Math.min(cellRad, discRad), large = Math.max(cellRad, discRad);
  return lensShare(small, large, apartRad) * capSr(small) / capSr(cellRad);
}

// source: the golden angle, to spread points evenly over a cap
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

export function capPoints(at: Vector3, cellRad: number, count: number): Vector3[] {
  const east = unit(cross(Math.abs(at[2]) < .9 ? [0, 0, 1] : [1, 0, 0], at)) as Vector3, north = cross(at, east), depth = capSr(cellRad);
  return Array.from({ length: count }, (_, i) => {
    const cos = 1 - (i + .5) / count * depth, sin = Math.sqrt(Math.max(0, 1 - cos * cos)), turn = i * GOLDEN;
    return at.map((x, k) => x * cos + sin * (east[k]! * Math.cos(turn) + north[k]! * Math.sin(turn))) as Vector3;
  });
}

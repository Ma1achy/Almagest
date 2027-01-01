import { hypot, log2, two } from '../../../../../core/math/det';
import { CELLS, axisOf, direction, nodeAt, texelM } from '../../../../../core/math/geometry/cube';
import type { Vector3 } from '../../../../../core/math/vec';
import { warmerBySlope } from '../../../../../core/physics/matter/weather/hill-climate';
import { dot, len, shown } from '../../../terrain/noise';
import { steep } from '../../land/ground/tangent';
import type { Air } from '../globe';
import { livingSheet, tileOf, type Forming, type Living, type LivingSheet } from './relief';

// source: OURS, a slope gives its warmth to the air over some metres, so a bump that is shorter has none of its own
const SLOPE_M = 8;
export const causeLevel = (radiusM: number): number => Math.max(0, Math.round(log2(texelM(radiusM, 0) / SLOPE_M)));
// source: OURS, a texel that is as wide as its hills holds their warm and their cold side, which are even together
const HILLS_M = 16e3;

// source: OURS, the mean way to the suns over a day and a year lies in the plane of the equator, on the side of the place; on a world that holds still it is one way
function warmerK(w: Living | Forming, air: Air, d: Vector3, rise: Vector3): number {
  const tan = len(rise);
  if (!(tan > 0)) return 0;
  const { planet: p } = w, around = hypot(d[0], d[1]) || 1, sun = p.still ? [1, 0, 0] as const : [d[0] / around, d[1] / around, 0] as const;
  const flat = dot(d, [...sun]), faces = (flat - dot(rise, [...sun])) / hypot(1, tan);
  return warmerBySlope(air.seasonal.record.sky.suns.reduce((sum, { fluxWm2 }) => sum + fluxWm2, 0), faces, flat, p.pressure);
}

// source: OURS, where a place lies on a line between two faces of the cube, or three, each takes the slope along its own rows; all tell the mean of them, or snow would begin at that line on one side
function warmerAt(w: Living | Forming, air: Air, face: number, level: number, x: number, y: number, rise: Vector3): number {
  const many = CELLS * two(level), d = direction(face, nodeAt(level, x), nodeAt(level, y)), own = warmerK(w, air, d, rise);
  if (x % many && y % many || x < 0 || y < 0 || x > many || y > many) return own;
  let sum = own, count = 1;
  for (let other = 0; other < 6; other++) {
    const a = axisOf(other), away = other & 1 ? -d[a]! : d[a]!, [X, Y] = [d[(a + 1) % 3]!, d[(a + 2) % 3]!].map(c => Math.round((c / away + 1) / 2 * many)) as [number, number];
    if (other === face || !(away > 0) || X < 0 || Y < 0 || X > many || Y > many) continue;
    const ground = livingSheet(w, other, level, X - 1, Y - 1, 3, 3);
    sum += warmerK(w, air, d, steep(w, other, level, ground, 1, 1));
    count++;
  }
  return sum / count;
}

const held = new WeakMap<LivingSheet, Float32Array>();
// source: OURS, a finer page reads the slopes of that one level between its places, so that every level tells one warmth there
function fromSlopes(w: Living | Forming, air: Air, s: LivingSheet, face: number, down: number, level: number): Float32Array {
  const had = held.get(s);
  if (had) return had;
  const wide = two(down), a = Math.floor(s.x0 / wide), b = Math.floor(s.y0 / wide), nx = Math.floor((s.x0 + s.nx - 1) / wide) + 2 - a, ny = Math.floor((s.y0 + s.ny - 1) / wide) + 2 - b;
  const ground = livingSheet(w, face, level, a - 1, b - 1, nx + 2, ny + 2);
  const nodes = Float64Array.from({ length: nx * ny }, (_, n) => {
    const x = n % nx, y = Math.floor(n / nx);
    return warmerAt(w, air, face, level, a + x, b + y, steep(w, face, level, ground, x + 1, y + 1));
  });
  const out = Float32Array.from({ length: s.nx * s.ny }, (_, i) => {
    const u = (s.x0 + i % s.nx) / wide - a, v = (s.y0 + Math.floor(i / s.nx)) / wide - b, x = Math.floor(u), y = Math.floor(v), p = u - x, q = v - y, n = y * nx + x;
    return (1 - q) * ((1 - p) * nodes[n]! + p * nodes[n + 1]!) + q * ((1 - p) * nodes[n + nx]! + p * nodes[n + nx + 1]!);
  });
  held.set(s, out);
  return out;
}

export function slopeWarmthK(w: Living | Forming, air: Air, d: Vector3, s: LivingSheet, i: number, rise: Vector3, texel: number): number {
  const told = shown(HILLS_M, texel), tile = tileOf(s), level = causeLevel(w.radiusM);
  if (!told) return 0;
  if (!tile) return told * warmerK(w, air, d, rise);
  return tile.level > level ? fromSlopes(w, air, s, tile.face, tile.level - level, level)[i]!
    : told * warmerAt(w, air, tile.face, tile.level, s.x0 + i % s.nx, s.y0 + Math.floor(i / s.nx), rise);
}

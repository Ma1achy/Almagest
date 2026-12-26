import { turnBy } from '../engine/stand';
import { parts as shipParts } from '../kinds/space-ship/form';
import { shipOf } from '../kinds/space-ship';
import { parts as stationParts } from '../kinds/space-station/form';
import { stationOf } from '../kinds/space-station';
import type { MapShip } from '../session/system-map';
import { Dots, WHITE } from './screen';

export function craftShape(ship: MapShip, size: number) {
  const pieces = ship.craft === 'space-station' ? stationParts(stationOf(ship.seed, ship.round)) : shipParts(shipOf(ship.seed, ship.round));
  const shapes = pieces.pieces.filter(p => p.half.some(Boolean)).map(p => {
    const [a, b, c] = p.half;
    return Array.from({ length: 8 }, (_, k) => {
      const [x, y, z] = turnBy(p.turn, [k & 1 ? a : -a, k & 2 ? b : -b, k & 4 ? c : -c]);
      return [p.at[0] + x, -(p.at[2] + z) + (p.at[1] + y) / 2] as const;
    });
  });
  const points = shapes.flat(), xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const centre = (a: number[]) => (Math.max(...a) + Math.min(...a)) / 2;
  const x = centre(xs), y = centre(ys), half = (size - 1) / 2, scale = half / Math.max(Math.max(...xs) - x, Math.max(...ys) - y);
  const d = new Dots(size, size);
  for (const part of shapes) for (const [k, a] of part.entries()) for (const edge of [1, 2, 4]) {
    if (k & edge) continue;
    const b = part[k | edge]!;
    d.line(half + (a[0] - x) * scale, half + (a[1] - y) * scale, half + (b[0] - x) * scale, half + (b[1] - y) * scale, WHITE);
  }
  return d.data;
}

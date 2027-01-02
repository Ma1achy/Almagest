import type { LocalPoint2, Metres } from '../../../settlements/units';

// source: cloud/settlements d2f53bc62 settlements/geo.ts
export function pointInPolygon(ring: readonly LocalPoint2[], eastM: Metres, northM: Metres): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if ((a[1] > northM) !== (b[1] > northM) && eastM < ((b[0] - a[0]) * (northM - a[1])) / (b[1] - a[1]) + a[0]) {
      inside = !inside;
    }
  }
  return inside;
}

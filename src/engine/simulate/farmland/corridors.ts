import { outsideCorridor } from '../../../makers/built/farmland/parcels';
import type { RouteSegment } from '../../../makers/built/settlements/routes';
import type { RiverStream } from '../../../makers/built/settlements/siting/terrain';
import type { LocalPoint2 } from '../../../makers/built/settlements/units';
import { beside, box, Index, type Point2 } from '../../../makers/built/towns/settlements/land/geo';

interface CorridorSurvey {
  readonly grid: { readonly stepM: number; readonly streams: readonly Pick<RiverStream, 'points' | 'widthsM'>[] };
  readonly routes: { readonly routes: readonly Pick<RouteSegment, 'kind' | 'points' | 'widthM'>[] };
}

function turnAt(a: Point2, b: Point2, c: Point2) {
  return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
}

function putCorridor(index: Index<readonly LocalPoint2[]>, points: readonly LocalPoint2[], widthM: (i: number) => number) {
  if (points.length < 2) return;
  const centre: Point2[] = points.map(point => [...point]);
  const sides = beside(centre, 1).map(([x, y], i): readonly [Point2, Point2] => {
    const [eastM, northM] = centre[i]!, halfM = widthM(i) / 2;
    const dxM = (x - eastM) * halfM, dyM = (y - northM) * halfM;
    return [[eastM + dxM, northM + dyM], [eastM - dxM, northM - dyM]];
  });
  for (let i = 1; i < sides.length; i++) {
    const [left, right] = sides[i - 1]!, [nextLeft, nextRight] = sides[i]!;
    const span = [left, right, nextRight, nextLeft];
    const turns = span.map((a, j) => turnAt(a, span[(j + 1) % 4]!, span[(j + 2) % 4]!));
    if (turns.every(turn => turn > 0)) {
      index.add(box(span), span);
      continue;
    }
    const triangles: readonly [Point2, Point2, Point2][] = [[left, right, nextRight], [left, nextRight, nextLeft]];
    for (const [a, b, c] of triangles) {
      const turn = turnAt(a, b, c);
      if (turn !== 0) index.add(box([a, b, c]), turn > 0 ? [a, b, c] : [a, c, b]);
    }
  }
}

export function farmCorridors(region: CorridorSurvey) {
  const corridors = new Index<readonly LocalPoint2[]>(region.grid.stepM);
  for (const stream of region.grid.streams) putCorridor(corridors, stream.points, i => stream.widthsM[i]!);
  for (const route of region.routes.routes) {
    if (route.kind === 'wire' || route.kind === 'ship-lane') continue;
    putCorridor(corridors, route.points, () => route.widthM);
  }
  return (ring: readonly LocalPoint2[]) => {
    const touched = corridors.find(box(ring.map(point => [...point])));
    return touched.reduce<readonly (readonly LocalPoint2[])[]>((parcels, corridor) => parcels.flatMap(parcel => outsideCorridor(parcel, corridor)), [ring]);
  };
}

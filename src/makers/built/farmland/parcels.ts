import { hypot } from '../../../core/math/det';
import { broken } from '../../../core/result';
import type { LocalPoint2 } from '../settlements/units';

export type FieldPattern = 'open strips' | 'contour strips' | 'enclosed plots' | 'survey plots' | 'pasture';

export interface ParcelCell {
  readonly centreM: LocalPoint2;
  readonly sideM: number;
  readonly grade: LocalPoint2;
  readonly pattern: FieldPattern;
  readonly holdings: number;
}

type Ring = readonly LocalPoint2[];

function divide(ring: Ring, across: LocalPoint2, cutAt: (least: number, most: number) => number): readonly [Ring, Ring] {
  const offsets = ring.map(([x, y]) => x * across[0] + y * across[1]);
  const least = Math.min(...offsets), most = Math.max(...offsets);
  const cut = cutAt(least, most);
  const before: LocalPoint2[] = [], after: LocalPoint2[] = [];
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    const point = ring[i]!, next = ring[j]!;
    const from = offsets[i]! - cut, to = offsets[j]! - cut;
    if (from <= 0) before.push(point);
    if (from >= 0) after.push(point);
    if ((from < 0 && to > 0) || (from > 0 && to < 0)) {
      const share = from / (from - to);
      const crossing: LocalPoint2 = [point[0] + (next[0] - point[0]) * share, point[1] + (next[1] - point[1]) * share];
      before.push(crossing);
      after.push(crossing);
    }
  }
  return [before, after];
}

function longAxis(ring: Ring): LocalPoint2 {
  const east = ring.map(point => point[0]), north = ring.map(point => point[1]);
  return Math.max(...east) - Math.min(...east) >= Math.max(...north) - Math.min(...north) ? [1, 0] : [0, 1];
}

export function parcelsIn(cell: ParcelCell): readonly Ring[] {
  return [...surveyParcels(cell)];
}

export function* surveyParcels({ centreM: [eastM, northM], sideM, grade, pattern, holdings }: ParcelCell): Generator<Ring> {
  if (!Number.isSafeInteger(holdings) || holdings < 1 || !Number.isFinite(sideM) || sideM <= 0) {
    broken('A parcel cell needs a positive side in metres and a positive whole number of holdings');
  }
  const halfM = sideM / 2;
  const westM = eastM - halfM, southM = northM - halfM, eastEdgeM = eastM + halfM, northEdgeM = northM + halfM;
  const cell: Ring = [[westM, southM], [eastEdgeM, southM], [eastEdgeM, northEdgeM], [westM, northEdgeM]];
  const slope = hypot(...grade);
  const fixed: LocalPoint2 | undefined = pattern === 'contour strips' && slope > 0 ? [grade[0] / slope, grade[1] / slope]
    : pattern === 'open strips' ? [1, 0] : undefined;
  function* lay(ring: Ring, count: number): Generator<Ring> {
    if (count === 1) {
      yield ring;
      return;
    }
    const before = Math.floor(count / 2);
    const [left, right] = divide(ring, fixed ?? longAxis(ring), (least, most) => least + (most - least) * before / count);
    yield* lay(left, before);
    yield* lay(right, count - before);
  }
  yield* lay(cell, holdings);
}

export function parcelsWithin(ring: Ring, [eastM, northM]: LocalPoint2, sideM: number): Ring {
  const halfM = sideM / 2;
  const [, east] = divide(ring, [1, 0], () => eastM - halfM);
  const [, north] = divide(east, [0, 1], () => northM - halfM);
  const [west] = divide(north, [1, 0], () => eastM + halfM);
  const [south] = divide(west, [0, 1], () => northM + halfM);
  return south;
}

export function outsideCorridor(parcel: Ring, corridor: Ring): readonly Ring[] {
  const remainder: Ring[] = [];
  let inside = parcel;
  for (const [i, a] of corridor.entries()) {
    const b = corridor[(i + 1) % corridor.length]!;
    const across: LocalPoint2 = [a[1] - b[1], b[0] - a[0]];
    const [outside, next] = divide(inside, across, () => a[0] * across[0] + a[1] * across[1]);
    if (next.length < 3) return [parcel];
    if (outside.length >= 3) remainder.push(outside);
    inside = next;
  }
  return remainder;
}

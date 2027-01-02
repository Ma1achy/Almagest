import { failed, succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { TownPlot } from '../../settlements/town';
import { frameOf, type Wing } from '../architecture/buildings/house/index';
import { place } from '../architecture/buildings/house/roof';
import type { PlotFrame } from './gives';

export function plotPoint({ originM, along: [east, north] }: PlotFrame, xM: number, yM: number): readonly [number, number] {
  return [originM[0] + east * xM - north * yM, originM[1] + north * xM + east * yM];
}

export function footprintOf(plot: TownPlot): Answer<{ readonly frame: PlotFrame; readonly widthM: number; readonly depthM: number }> {
  const ring = plot.building.footprint;
  const edge = plot.frontEdgeIndex;
  const front = ring[edge], right = ring[(edge + 1) % ring.length], back = ring[(edge + 2) % ring.length];
  if (!front || !right || !back || ring.length !== 4) {
    return failed({ kind: 'part-not-in-yet', what: 'a building for this footprint' });
  }
  const eastM = right[0] - front[0], northM = right[1] - front[1];
  const widthM = Math.hypot(eastM, northM), depthM = Math.hypot(back[0] - right[0], back[1] - right[1]);
  if (!(widthM > 0 && depthM > 0 && Number.isFinite(widthM) && Number.isFinite(depthM))) {
    return failed({ kind: 'outside-law', law: 'plot footprint', says: 'The footprint needs two finite dimensions.' });
  }
  return succeeded({ frame: { originM: [front[0], front[1], plot.building.baseElevationM], along: [eastM / widthM, northM / widthM] },
    widthM, depthM });
}

export function standsOn(wing: Wing, widthM: number, depthM: number): boolean {
  const frame = frameOf(wing);
  // source: binary64 spacing and rounding across the two rotations in the existing wing frame.
  const roundoffM = 8 * Number.EPSILON * Math.max(widthM, depthM);
  return [place(frame, 0, 0, 0), place(frame, wing.w, 0, 0), place(frame, wing.w, wing.d, 0), place(frame, 0, wing.d, 0)]
    .every(([x, y]) => x >= -roundoffM && y >= -roundoffM && x <= widthM + roundoffM && y <= depthM + roundoffM);
}

export function localPoint({ originM, along: [east, north] }: PlotFrame, [xM, yM]: readonly [number, number]): [number, number] {
  // source: settlements/builder.ts theirs, projection onto the street and inward unit axes.
  const x = xM - originM[0], y = yM - originM[1];
  return [east * x + north * y, east * y - north * x];
}

export interface Range {
  readonly atM: [number, number];
  readonly widthM: number;
  readonly depthM: number;
}

export function rangesOf(plot: TownPlot, frame: PlotFrame): Answer<Range[]> {
  const ranges: Range[] = [];
  for (const ring of plot.building.secondaryFootprints ?? []) {
    const [a, b, c] = ring;
    if (!a || !b || !c || ring.length !== 4) return failed({ kind: 'part-not-in-yet', what: 'a non-rectangular wing' });
    const atM = localPoint(frame, a);
    const widthM = localPoint(frame, b)[0] - atM[0], depthM = localPoint(frame, c)[1] - atM[1];
    if (!(widthM > 0 && depthM > 0 && Number.isFinite(widthM + depthM))) {
      return failed({ kind: 'outside-law', law: 'plot footprint', says: 'Give each wing a positive width and depth.' });
    }
    ranges.push({ atM, widthM, depthM });
  }
  return succeeded(ranges);
}

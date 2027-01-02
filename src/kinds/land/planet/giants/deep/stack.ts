import * as det from '../../../../../core/math/det';
import { interp } from '../../../../../core/math/table';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { giantWarmthAtBar } from '../../../../../makers/land/weather/giant/mean';
import { cloudDecks, JUPITER_METALS, type GiantCloudDeck } from '../../../../../makers/land/weather/giant/decks';
import type { Falling } from '../fall/flow';
import { airOf } from '../fall/air';
import { densityAt } from '../fall/column';

export interface Stack {
  readonly decks: readonly GiantCloudDeck[];
  barAt(altitudeM: number): number;
  altitudeAtBar(bar: number): number;
  warmthAt(altitudeM: number): number;
  densityAt(altitudeM: number): number;
}

// source: the same steps as levelAt, so that the two agree at every whole decade.
const PER_DECADE = 40, HIGHEST_DECADE = -5, DEEPEST_DECADE = 7;

export function stackAt({ record, world, profile }: Falling, direction: Vector3): Stack {
  const air = airOf(world), bars: number[] = [], heights: number[] = [];
  const warmth = (bar: number) => giantWarmthAtBar(record, air, direction, bar);
  const rise = (from: number, step: number) => {
    const mid = det.pow10(from + step / 2);
    // source: hydrostatic balance, dz = -dP / (rho g), with dP = P ln 10 dlog10 P.
    return -mid * 1e5 * Math.LN10 * step / (densityAt(profile, air, mid, warmth(mid)) * air.gravityMS2);
  };
  const step = 1 / PER_DECADE, zero = -HIGHEST_DECADE * PER_DECADE, count = (DEEPEST_DECADE - HIGHEST_DECADE) * PER_DECADE + 1;
  for (let i = 0; i < count; i++) bars.push((i - zero) * step);
  heights.length = count;
  heights[zero] = 0;
  for (let i = zero + 1; i < count; i++) heights[i] = heights[i - 1]! + rise(bars[i - 1]!, step);
  for (let i = zero - 1; i >= 0; i--) heights[i] = heights[i + 1]! + rise(bars[i + 1]!, -step);
  const upward = [...heights].reverse(), logs = [...bars].reverse();
  const altitudeAtBar = (bar: number) => interp(det.log10(bar), bars, heights);
  const barAt = (altitudeM: number) => det.pow10(interp(altitudeM, upward, logs));
  return {
    decks: cloudDecks(air, { metals: record.metals ?? JUPITER_METALS }, warmth, altitudeAtBar, 1, 0),
    altitudeAtBar, barAt,
    warmthAt: altitudeM => warmth(barAt(altitudeM)),
    densityAt: altitudeM => { const bar = barAt(altitudeM); return densityAt(profile, air, bar, warmth(bar)); },
  };
}

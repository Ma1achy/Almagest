import type { Moment } from '../../../../../src/universe/time/clock';
import { SECOND } from '../../../../../src/universe/time/clock';
import { cos, sin } from '../../../../../src/core/math/det';
import { MindRegion, type MindRegionOptions, type PlaceFaces, type PlaceHappening, type PlaceWays } from '../../../../../src/makers/life/minds';
import { lengthVec3, mixVec3, subVec3, unitFlatVec3 } from '../../../../../src/makers/life/minds/math';

/** Rolling ground with a lake in its north, straight ways, and a plain year of 365.2422 days: numbers for tests, not a world. */
export function plainPlace({ daySeconds = 86400, yearDays = 365.2422, yieldKgCm2Yr = 0.6, happenings = [] as readonly PlaceHappening[] } = {}): PlaceFaces {
  const daySteps = BigInt(Math.round(daySeconds * 1024)) * SECOND / 1024n, yearSteps = BigInt(Math.round(daySeconds * yearDays)) * SECOND;
  const straight: PlaceWays = { between(fromM, toM) {
    const way = subVec3([toM[0], toM[1], 0], [fromM[0], fromM[1], 0]), lengthM = lengthVec3(way);
    return { lengthM, readAtDistanceM: m => ({ positionM: mixVec3([fromM[0], fromM[1], 0], [toM[0], toM[1], 0], lengthM ? Math.min(1, m / lengthM) : 1), direction: unitFlatVec3(way) }) };
  } };
  const share = (time: Moment, steps: bigint) => Number(((time % steps) + steps) % steps) / Number(steps);
  return {
    climate: { daySteps, yearSteps, at: (_x, _y, time) => ({ kelvin: 285 + 11 * sin(6.283185307179586 * (share(time, yearSteps) - 0.08)), rainMmPerDay: 2,
      daylightShare: 0.5 + 0.15 * sin(6.283185307179586 * share(time, yearSteps)), yieldKgCm2Yr }) },
    ground: { sideM: 8192, openShare: 0.9, heightM: (x, y) => 12 * sin(x / 700) * cos(y / 900), foodShare: (x, y) => 0.5 + 0.5 * sin(x / 23) * cos(y / 31), openAt: (_x, y) => y < 3300 },
    ways: straight,
    happenings: { between: (start, end) => happenings.filter(h => h.end >= start && h.start <= end) },
  };
}

export function openPlace(options: Partial<MindRegionOptions> = {}, place?: Parameters<typeof plainPlace>[0]): MindRegion {
  const opened = MindRegion.open({ universeSeed: 29, regionAddress: 'world:3/steppe', faces: plainPlace(place), ...options });
  if (!opened.ok) throw Error(opened.error.kind);
  return opened.value;
}

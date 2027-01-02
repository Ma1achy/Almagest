import { BoundedMap } from '../../../core/memory/cache';
import { cartesianCell, cellMiddleM, type CartesianCell } from '../../../core/math/geometry/voxel';
import { unit } from '../../../core/math/vec';
import { attemptAsync, succeeded } from '../../../core/result';
import type { WaterReading } from '../../../makers/land/waters/face';
import type { Answer, PlaceAsked, Take, UniverseAsked } from '../../../universe/address/faces';
import { SECOND, tick } from '../../../universe/time/clock';
import { atPlace } from '../../run/fields/addressed';
import type { Jobs, Plan } from '../../run/jobs/queue';
import { bodyOf, type Visitor } from './visitor';

export type WalkingWater = Pick<WaterReading, 'surfacePresent' | 'surfaceLevelM' | 'stillLevelM' | 'figureRiseM' | 'flowVectorBodyMS' | 'iceThicknessM' | 'iceCarriesKg' | 'iceGrip'>;
export type Underfoot = (place: PlaceAsked, who: Visitor) => Promise<Answer<WalkingWater>>;
type Query = { universe: UniverseAsked; address: string; ticks: string; cell: CartesianCell; cellM: number };

// source: one query per universe tick at most for a stationary walker.
const interval = SECOND / tick(SECOND);
const plan = { id: 'solid-contact', jobs: {
  // source: the same dated waters and weather as the ground district.
  underfoot: { estimateMs: 1000, keep: 'walking-water-4', alone: ({ address }: Query) => 'ground ' + address },
} } satisfies Plan;

export function waterJobs(takeFor: (universe: UniverseAsked, dated: boolean) => Take) {
  const sources = new BoundedMap<string, Take>(4);
  async function run({ universe, address, ticks, cell, cellM }: Query): Promise<Answer<WalkingWater>> {
    const take = sources.getOrMake(JSON.stringify(universe), () => takeFor(universe, true));
    const water = await atPlace(take, 'waters', { address, moment: BigInt(ticks) });
    if (!water.ok) return water;
    const read = water.value.at({ direction: unit(cellMiddleM(cell, cellM)), cellM });
    if (!read.ok) return read;
    const { surfacePresent, surfaceLevelM, stillLevelM, figureRiseM, flowVectorBodyMS, iceThicknessM, iceCarriesKg, iceGrip } = read.value;
    return succeeded({ surfacePresent, surfaceLevelM, stillLevelM, figureRiseM, flowVectorBodyMS, iceThicknessM, iceCarriesKg, iceGrip });
  }
  return [{ ...plan, jobs: { underfoot: { ...plan.jobs.underfoot, run } } }];
}

export function waterUnderfoot(jobs: () => Pick<Jobs, 'request'>, universe: UniverseAsked): Underfoot {
  const kept = new BoundedMap<string, Promise<Answer<WalkingWater>>>(4);
  return ({ address, moment }, who) => {
    const cellM = 2 * bodyOf(who).body.r;
    const query = { universe, address, ticks: String(tick(moment) * interval), cell: cartesianCell(who.eye, cellM), cellM };
    const key = JSON.stringify(query);
    return kept.getOrMake(key, async () => {
      const read = await attemptAsync(() => jobs().request<Answer<WalkingWater>>(plan, 'underfoot', query, 'standing'),
        why => ({ kind: 'not-loaded', face: 'waters', why: String(why) } as const));
      const answer = read.ok ? read.value : read;
      if (!answer.ok) kept.delete(key);
      return answer;
    });
  };
}

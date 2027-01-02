import { BoundedMap } from '../../../../../core/memory/cache';
import { failed, succeeded } from '../../../../../core/result';
import type { Answer, PlaceAsked, Take, UniverseAsked } from '../../../../../universe/address/faces';
import { planetPlan } from '../../requests';
import { addressedLand, sharedGround } from './addressed';
import { atTheEnd } from '../../../../../core/workers/steps';
import { Until } from '../../../../../engine/run/jobs/queue';
import { pageSteps, type MadePage, type PageJob } from './work';

export interface District { universe: UniverseAsked; address: PlaceAsked['address']; ticks: string }
export type DistrictJob = PageJob & { district: District };

export function districtJob(takeFor: (universe: UniverseAsked) => Take) {
  // source: worldFor in engine/run/fields/near keeps four working worlds.
  const sources = new BoundedMap<string, { take: Take; read: ReturnType<typeof sharedGround> }>(4);
  async function* steps({ district, ...job }: DistrictJob): AsyncGenerator<void | Until, Answer<MadePage>> {
    const { address, universe, ticks } = district;
    const { take, read } = sources.getOrMake(JSON.stringify(district), () => {
      const take = takeFor(universe);
      return { take, read: sharedGround(take) };
    });
    const asked = { address, moment: BigInt(ticks) };
    const opening = addressedLand({ take, asked, roofReady: () => false }, job, read);
    yield new Until(opening);
    const opened = await opening;
    if (!opened.ok) return opened;
    if (opened.value.radiusM !== job.radiusM) return failed({ kind: 'outside-law', law: 'ground', says: 'Use the radius of this body at the requested date.' });
    return succeeded(yield* pageSteps({ ...job, ...opened.value }));
  }
  return { ...planetPlan.jobs.district, steps, run: (job: DistrictJob) => atTheEnd(steps(job)) };
}

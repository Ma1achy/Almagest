import { attemptAsync, failed } from '../../core/result';
import { existingWork, hasWorkers, work } from '../../engine/run/jobs/index';
import type { JobSource, Plan } from '../../engine/run/jobs/queue';
import type { WorldLand } from '../../makers/land/planet-sites/living/gives';
import type { Answer, Face, Take, UniverseAsked } from '../../universe/address/faces';
import { read, written } from '../../universe/time/clock';
import type { TakeFor } from '../plug/contract';
import { landDate, worldLandAt } from './dated-surface';

interface LandRequest extends UniverseAsked { readonly address: string; readonly ticks: string }
interface MadeLand { readonly result: Answer<WorldLand> }

// source: seed 1 star 11/0/0/0/39 in Node on a shared Mac, 926 ms for its fifteen bodies with their star
const land = { estimateMs: 60, keep: 'world-land-1', remember: true } as const;
const plan = { id: 'deep-field', jobs: { land } } satisfies Plan;

export const landJobs = (takeFor: TakeFor): JobSource => ({ id: plan.id, jobs: { land: { ...land,
  async run({ address, ticks, seed, how }: LandRequest): Promise<MadeLand> {
    const moment = read(ticks);
    return { result: moment.ok ? await worldLandAt(takeFor({ seed, how }), { address, moment: moment.value }) : failed({ kind: 'outside-law', law: 'land clock', says: moment.error.message }) };
  },
} } });

export function landFrom(take: Take, universe: UniverseAsked): Face<WorldLand> {
  return { of: async (asked): Promise<Answer<WorldLand>> => {
    const jobs = hasWorkers() ? existingWork() ?? work() : undefined;
    if (!jobs) return worldLandAt(take, asked);
    const request: LandRequest = { ...universe, address: asked.address, ticks: written(landDate(asked.moment)) };
    const made = await attemptAsync(() => jobs.request<MadeLand>(plan, 'land', request, 'screen'), why => ({ kind: 'not-loaded', face: 'world-land', why: String(why) } as const));
    return made.ok ? made.value.result : made;
  } };
}

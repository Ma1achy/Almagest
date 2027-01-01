import { attemptAsync } from '../../../core/result';
import { hasWorkers, work } from '../../../engine/run/jobs';
import type { Plan } from '../../../engine/run/jobs/queue';
import { madeSoon, birthsOf } from '../../../makers/built/made/core';
import { PUFF_LASTS_S } from '../../../engine/render/volume/clouds/puffs';
import type { Answer } from '../../../universe/address/faces';

// source: OURS, a trail holds the puffs of the last 25 s, which a renewal a second or two late still asks for, and those that will be born until the next
export const AHEAD_S = 4;
const SEEN_S = PUFF_LASTS_S + 2;
interface TrailAsk { readonly craft: string; readonly timeS: number }
// source: MEASURED with node on an M3 under load (1 January 2027): 225 to 630 ms of a processor for the whole climb the first time, then 1 to 5
const plan = { id: 'plume', jobs: { trail: { estimateMs: 250 } } } satisfies Plan;
async function trail({ craft, timeS }: TrailAsk): Promise<Float64Array> {
  await madeSoon();
  return birthsOf(craft, timeS, timeS - SEEN_S, timeS + AHEAD_S);
}
export const plumeJobs = { ...plan, jobs: { trail: { ...plan.jobs.trail, run: trail } } };

export const trailSoon = (craft: string, timeS: number): Promise<Answer<Float64Array>> =>
  attemptAsync(() => hasWorkers() ? work().request<Float64Array>(plan, 'trail', { craft, timeS } satisfies TrailAsk, 'screen') : trail({ craft, timeS }),
    why => ({ kind: 'not-loaded', face: 'clouds', why: String(why) }));

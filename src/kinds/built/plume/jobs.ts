import { attemptAsync } from '../../../core/result';
import { hasWorkers, work } from '../../../engine/run/jobs';
import type { JobSource } from '../../../engine/run/jobs/queue';
import { madeSoon, birthsOf } from '../../../makers/built/made/core';
import { TRAIL_LASTS_S } from '../../../engine/render/volume/clouds/puffs';
import type { Answer } from '../../../universe/address/faces';

// source: OURS, a trail holds the births of as long as it is seen and those until the next time it is made, which may come late
export const AHEAD_S = 4;
const SEEN_S = TRAIL_LASTS_S + 2;
export interface TrailAsk { readonly craft: string; readonly timeS: number }
async function trail({ craft, timeS }: TrailAsk): Promise<Float64Array> {
  await madeSoon();
  return birthsOf(craft, timeS, timeS - SEEN_S, timeS + AHEAD_S);
}
export async function* trailSteps({ craft, timeS }: TrailAsk): AsyncGenerator<void, Float64Array> {
  await madeSoon();
  yield;
  return birthsOf(craft, timeS, timeS - SEEN_S, timeS + AHEAD_S);
}
// source: MEASURED with node on an M3 under load (1 January 2027): 397 to 913 ms for the whole climb the first time, then 0.1 to 5 ms on the same worker
export const plumeJobs = { id: 'plume', jobs: { trail: {
  estimateMs: 400, keep: 'plume-trail-1', sliceMs: () => 8, alone: ({ craft }: TrailAsk) => 'plume ' + craft,
  run: trail, steps: trailSteps,
} } } satisfies JobSource;

export const trailSoon = (craft: string, timeS: number): Promise<Answer<Float64Array>> =>
  attemptAsync(() => hasWorkers() ? work().request<Float64Array>(plumeJobs, 'trail', { craft, timeS } satisfies TrailAsk, 'screen') : trail({ craft, timeS }),
    why => ({ kind: 'not-loaded', face: 'clouds', why: String(why) }));

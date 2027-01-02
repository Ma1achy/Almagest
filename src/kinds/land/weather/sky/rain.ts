import { attemptAsync } from '../../../../core/result';
import { noteFailure } from '../../../../core/workers/spawn';
import type { Jobs, Plan, WorldOf } from '../../../../engine/run/jobs/queue';
import { landDate } from '../../../../makers/land/planet-sites/living/land-date';
import { WEATHER_LAW } from '../../../../makers/land/weather/law';
import type { RainTable } from '../../../../makers/land/weather/sky/rain-share';
import type { Answer } from '../../../../universe/address/faces';
import { written, type Moment } from '../../../../universe/time/clock';

export const RAIN_TOPIC = 'rain by latitude';
export type MadeRain = Answer<RainTable | undefined>;

export const rainPlan = { id: 'weather', jobs: {
  // source: seed 1 A2 in Node on an M3, 1.0 to 1.1 s of processor time for the 18 bands of a world, some 50 ms each, of which the storms of its 24 dates are .1 s
  rain: { world: (asked: WorldOf) => asked, estimateMs: 1100, sliceMs: () => 8, keep: 'rain-share-1 ' + WEATHER_LAW, remember: true,
    tells: (_: WorldOf, made: object) => {
      const told = made as MadeRain;
      if (!told.ok || !told.value) return;
      return { topic: RAIN_TOPIC, name: told.value.of, value: told.value };
    } },
} } satisfies Plan;

// source: OURS, no ground waits for it: a hand that reads rain before the table has come makes the few bands it needs, and they are the same
export async function rainSoon(jobs: Pick<Jobs, 'request'>, world: Omit<WorldOf, 'ticks'> & { readonly revision: number; readonly changes: string }, moment: Moment): Promise<void> {
  const asked = { ...world, ticks: written(landDate(moment)) };
  const made = await attemptAsync(() => jobs.request<MadeRain>(rainPlan, 'rain', asked, { reason: 'nearby', of: asked.address }), why => ({ kind: 'not-loaded', face: 'weather', why: String(why) } as const));
  if (!made.ok) noteFailure('The rain of a world was not made ahead', made.error);
  else if (!made.value.ok) noteFailure('The rain of a world was not made ahead', made.value.error);
}

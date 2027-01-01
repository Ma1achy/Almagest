import { attemptAsync, succeeded } from '../../../core/result';
import type { Bands } from '../../../core/physics/light/emission/bands';
import type { WithDaylight } from '../../../makers/shared/light/sources/daylight';
import { makeAirLight, takeAirLight, type AirLightAsk } from '../../../makers/shared/light/sources/sky-share';
import type { Answer } from '../../../universe/address/faces';
import { hasWorkers, work } from '../../run/jobs';
import type { JobSource } from '../../run/jobs/queue';

export const airLightJobs = { id: 'light', jobs: {
  // source: the arrival at two shores in the twin, 440 to 730 ms for the light of one sun in fifteen bands
  air: { estimateMs: 600, keep: 'air-light-1', remember: true, key: ({ key }: AirLightAsk) => key, run: (ask: AirLightAsk) => ({ made: makeAirLight(ask) }) },
} } satisfies JobSource;

// source: an arrival in the twin (1 January 2027), a picture in other bands than these were asked for made the table on the page's own thread and stood for 1.4 s
export async function withAirLight<T extends WithDaylight>(light: T, bands?: Bands): Promise<Answer<T>> {
  const asks = light.airLights?.(bands);
  if (!asks || !hasWorkers()) return succeeded(light);
  if (!asks.ok) return asks;
  const made = await attemptAsync(() => Promise.all(asks.value.map(async ask => {
    const { made } = await work().request<{ made: Float64Array }>(airLightJobs, 'air', ask, 'screen');
    takeAirLight(ask.key, made, ask.lost.bm.length);
  })), why => ({ kind: 'not-loaded', face: 'light', why: String(why) } as const));
  return made.ok ? succeeded(light) : made;
}

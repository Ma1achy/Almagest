import { attemptAsync, succeeded } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import type { Jobs } from '../../../../engine/run/jobs/queue';
import type { Answer, AnswerFault } from '../../../../universe/address/faces';
import type { Moment } from '../../../../universe/time/clock';
import { AIR_STRIPS } from './globe';
import { skyJobs, type AirRequest, type EditedSky, type MadeAir, type ReadyRequest } from './jobs';
import type { Air as Strip } from './pieces';
import { rainSoon } from './rain';

export const airKey = ({ address, ticks, revision }: ReadyRequest) => JSON.stringify([address, ticks, revision]);

export interface AirReading {
  readonly key: string;
  readonly stop: AbortController;
  readonly answer: Promise<Answer<readonly Strip[] | undefined>>;
  pending: boolean;
}

export function startAir(jobs: Pick<Jobs, 'request'>, world: EditedSky, radiusPx: number, moment: Moment): AirReading {
  const stop = new AbortController();
  heard(rainSoon(jobs, { universe: { seed: world.seed, how: world.how }, address: world.address, revision: world.revision, changes: world.changes }, moment), 'The rain of ' + world.address);
  async function read() {
    const strips = await Promise.all(Array.from({ length: AIR_STRIPS }, (_, strip) =>
      jobs.request<MadeAir>(skyJobs, 'sky-air', { ...world, strip } satisfies AirRequest, 'screen', stop.signal, () => radiusPx)));
    const air: Strip[] = [];
    for (const { result } of strips) {
      if (!result.ok) return result;
      if (result.value) air.push(result.value);
    }
    return succeeded(air.length ? air : undefined);
  }
  const answer = attemptAsync(read, (why): AnswerFault => ({ kind: 'not-loaded', face: 'clouds', why: String(why) })).then(result => {
    reading.pending = false;
    return result.ok ? result.value : result;
  });
  const reading: AirReading = { key: airKey(world), stop, answer, pending: true };
  return reading;
}

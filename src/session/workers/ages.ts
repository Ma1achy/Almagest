import { attemptAsync } from '../../core/result';
import { recordText, type Jobs } from '../../engine/run/jobs/queue';
import { keyOf } from '../../universe/catalogue';
import type { CatalogueReader, GalaxyAge } from '../../universe/catalogue/read';
import { written } from '../../universe/time/clock';
import { catalogueJobs, type AgeAsk, type AgesAsk } from './catalogue-plan';

interface Dates {
  readonly indices: Map<string, number>;
  readonly answers: Promise<readonly GalaxyAge[]>;
}

export function crewAges(jobs: Jobs, radiusPx: (address: string) => number): CatalogueReader['age'] {
  const gathering = new Map<string, Dates>();
  return async ({ moment, ...ask }) => {
    const key = recordText(ask), ticks = written(moment);
    let dates = gathering.get(key);
    if (!dates) {
      const indices = new Map<string, number>();
      const answers = Promise.resolve().then(async () => {
        gathering.delete(key);
        const name = keyOf(ask.address), data: AgesAsk = { ...ask, ticks: [...indices.keys()] };
        const pixels = () => radiusPx(name);
        const read = await attemptAsync(async () => data.ticks.length === 1
          ? [await jobs.request<GalaxyAge>(catalogueJobs, 'age', { ...ask, ticks: data.ticks[0]! } satisfies AgeAsk, 'frame', undefined, pixels)]
          : jobs.request<GalaxyAge[]>(catalogueJobs, 'ages', data, 'frame', undefined, pixels), cause =>
          ({ kind: 'address-not-found', address: ask.address, why: 'Could not read the galaxy ages. ' + String(cause) } as const));
        return read.ok ? read.value : data.ticks.map(() => read);
      });
      dates = { indices, answers };
      gathering.set(key, dates);
    }
    const index = dates.indices.get(ticks) ?? dates.indices.size;
    dates.indices.set(ticks, index);
    return (await dates.answers)[index]!;
  };
}

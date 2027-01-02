import { attemptAsync, succeeded } from '../../core/result';
import type { Jobs } from '../../engine/run/jobs/queue';
import type { CatalogueReader } from '../../universe/catalogue/read';
import { crewAges } from './ages';
import { catalogueJobs, type GalaxyAnswer } from './catalogue-plan';

export const crewReader = (jobs: Jobs, radiusPx: (address: string) => number): CatalogueReader => ({
  async record(ask) {
    const read = await attemptAsync(() => jobs.request<GalaxyAnswer>(catalogueJobs, 'record', ask, 'screen'), cause =>
      ({ kind: 'record', address: ask.address, why: String(cause), message: 'Could not read the galaxy record. ' + String(cause) } as const));
    if (!read.ok) return read;
    return read.value.ok ? succeeded(read.value.value.record) : read.value;
  },
  age: crewAges(jobs, radiusPx),
});


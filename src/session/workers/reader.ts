import { attemptAsync, failed, succeeded } from '../../core/result';
import { work } from '../../engine/run/jobs/index';
import type { Jobs } from '../../engine/run/jobs/queue';
import { visitFor } from '../../search/distance/galaxy';
import { sayFault } from '../../universe/address/faces';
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

// source: OURS, the frame worker of the visit holds the galaxies in sight and their queue; a universe that is not being visited has none
export function pageReader(): CatalogueReader {
  let own: CatalogueReader | undefined;
  const queued = () => own ??= crewReader(work(), () => 0);
  return {
    async record(ask) {
      const visit = visitFor(ask.seed, ask.how);
      if (!visit) return queued().record(ask);
      const sent = await visit.record(ask);
      return sent.ok ? sent.value : failed({ kind: 'record', address: ask.address, why: sayFault(sent.error), message: 'Could not read the galaxy record. ' + sayFault(sent.error) });
    },
    async age(ask) {
      const visit = visitFor(ask.seed, ask.how);
      if (!visit) return queued().age(ask);
      const sent = await visit.age(ask);
      return sent.ok ? sent.value : failed({ kind: 'address-not-found', address: ask.address, why: 'Could not read the galaxy ages. ' + sayFault(sent.error) });
    },
  };
}

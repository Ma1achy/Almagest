import { failed } from '../../core/result';
import { visitFor } from '../../search/distance/galaxy';
import { sayFault } from '../../universe/address/faces';
import type { CatalogueReader } from '../../universe/catalogue/read';
import { untilLoaded } from '../until-loaded';

// source: OURS, the frame worker of the visit holds the galaxies in sight and their queue; a universe that is not being visited has none
export function pageReader(): CatalogueReader {
  let own: Promise<CatalogueReader> | undefined;
  const queued = () => own ??= untilLoaded('The reader of the catalogue', async () => {
    const [{ crewReader }, { work }] = await Promise.all([import('./reader'), import('../../engine/run/jobs')]);
    return crewReader(work(), () => 0);
  });
  return {
    async record(ask) {
      const visit = visitFor(ask.seed, ask.how);
      if (!visit) return (await queued()).record(ask);
      const sent = await visit.record(ask);
      return sent.ok ? sent.value : failed({ kind: 'record', address: ask.address, why: sayFault(sent.error), message: 'Could not read the galaxy record. ' + sayFault(sent.error) });
    },
    async age(ask) {
      const visit = visitFor(ask.seed, ask.how);
      if (!visit) return (await queued()).age(ask);
      const sent = await visit.age(ask);
      return sent.ok ? sent.value : failed({ kind: 'address-not-found', address: ask.address, why: 'Could not read the galaxy ages. ' + sayFault(sent.error) });
    },
  };
}

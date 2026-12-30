import { readCatalogueRecord } from '../../../../universe/catalogue/read';
import { failed, succeeded, type Result } from '../../../../core/result';
import { drawnSeed } from '../../../../universe/address';
import type { AnswerFault, Face, UniverseAsked } from '../../../../universe/address/faces';
import { keyOf, openCatalogue } from '../../../../universe/catalogue';
import { catalogueAddress } from '../../../../universe/catalogue/address';
import { galaxiesOf } from '../../../../universe/census/causes';
import { recall } from '../../../../universe/census/formation';
import { nowAt, timeLimitWords } from '../../../../universe/time/now';
import { openGalaxyLaws, type GalaxyLaws } from './face';
import { designedRecord } from './designed';
import { BASE_GALAXY_RECORDS, recordFromCensusGalaxy } from './records';

export function catalogueGalaxyLaws({ seed, how }: UniverseAsked): Face<GalaxyLaws> {
  const causes = galaxiesOf(how);
  let local: ReturnType<typeof openCatalogue> | undefined;
  return {
    async of({ address, moment }): Promise<Result<GalaxyLaws, AnswerFault>> {
      const design = BASE_GALAXY_RECORDS.find(record => record.address === address || record.address === 'record/' + address) ?? designedRecord(how, address);
      if (design) return succeeded(openGalaxyLaws(design));

      const at = catalogueAddress(address);
      if (!at.ok) return failed({ kind: 'nothing-there', address, what: 'galaxy with that name or address' });
      const now = nowAt(how, moment);
      if (!now.ok) return failed({ kind: 'outside-law', law: 'galaxy-evolution', says: timeLimitWords(now.error) });
      const found = await readCatalogueRecord({ seed, causes, address: at.value, now: { eta: now.value.eta } },
        () => local ??= openCatalogue({ seed, causes }));
      if (!found.ok) return failed({ kind: 'nothing-there', address, what: found.error.message });

      const { galaxy, address: catalogueAt } = found.value;
      const formation = recall(galaxy);
      const record = recordFromCensusGalaxy(galaxy, drawnSeed(seed, catalogueAt), keyOf(catalogueAt), moment, { formation });
      return succeeded(openGalaxyLaws(record, { formation }));
    },
  };
}

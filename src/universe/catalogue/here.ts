import { BoundedMap } from '../../core/memory/cache';
import { profileMs } from '../../core/tape/profile';
import { nextTurn } from '../../core/workers/turn';
import { stateAt } from '../ages/face';
import type { CatalogueCauses } from './cosmology';
import { openCatalogue, type Sky } from './index';
import { catalogueKey } from './key';
import { supplyCatalogue, type CatalogueAgeAsk, type CatalogueReader, type GalaxyAge } from './read';

// source: OURS, dates are read in pieces of this length, so that a stop or a shorter question gets in between
const DATES_MS = 2;
const skies = new BoundedMap<string, Sky>(3);
const skyOf = (seed: number, causes?: CatalogueCauses) => skies.getOrMake(catalogueKey(seed, causes), () => openCatalogue({ seed, causes }));

export function searchesHere(sky = skyOf): CatalogueReader {
  let last: Promise<unknown> = Promise.resolve(), until = 0;
  async function dated({ seed, causes, address, how, moment }: CatalogueAgeAsk): Promise<GalaxyAge> {
    if (profileMs() >= until) {
      await nextTurn();
      until = profileMs() + DATES_MS;
    }
    return stateAt({ sky: sky(seed, causes), address, how }, moment);
  }
  return {
    record: async ({ seed, causes, address, now }) => sky(seed, causes).recordNow(address, now.eta),
    age(ask) {
      const answer = last.then(() => dated(ask));
      last = Promise.allSettled([answer]);
      return answer;
    },
  };
}

export const searchCatalogueHere = (sky = skyOf): void => { supplyCatalogue(searchesHere(sky)); };

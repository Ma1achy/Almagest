import { profileMs } from '../../core/tape/profile';
import { nextTurn } from '../../core/workers/turn';
import { stateAt } from '../ages/face';
import { catalogueOf } from './shared';
import { supplyCatalogue, type CatalogueAgeAsk, type CatalogueReader, type GalaxyAge } from './read';

// source: OURS, dates are read in pieces of this length, so that a stop or a shorter question gets in between
const DATES_MS = 2;

export function searchesHere(sky = catalogueOf): CatalogueReader {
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

export const searchCatalogueHere = (sky = catalogueOf): void => { supplyCatalogue(searchesHere(sky)); };

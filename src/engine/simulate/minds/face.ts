import { failed, succeeded } from '../../../core/result';
import { populationFromWeb } from '../../../makers/life/minds/census';
import type { MindsSummary } from '../../../makers/life/biospheres/minds';
import type { SpeciesPopulation } from '../../../makers/life/minds/yield';
import type { MindNow, Minds } from '../../../makers/life/minds/gives';
import type { Answer, Face, Spot, Take } from '../../../universe/address/faces';
import { atPlace } from '../../run/fields/addressed';
import { inventoryAt } from './inventory';
import { regionRecords } from './region-records';

export function openMinds(take: Take): Face<Minds> {
  return { async of(asked): Promise<Answer<Minds>> {
    const life = await atPlace(take, 'life', asked);
    if (!life.ok) return life;
    const numbers = (spot: Spot, areaM2: number): Answer<MindsSummary> => Number.isFinite(areaM2) && areaM2 > 0
      ? life.value.numbers(spot, areaM2)
      : failed({ kind: 'outside-law', law: 'mind population area', says: 'Give a positive area in square metres.' });
    return succeeded({
      numbers,
      inventory: where => inventoryAt(take, asked, life.value, where),
      census(spot, areaM2, species): Answer<readonly SpeciesPopulation[]> {
        const numbersHere = numbers(spot, areaM2);
        if (!numbersHere.ok) return numbersHere;
        const populations = numbersHere.value.populations.filter(row => row.speciesId === species);
        if (!populations.length) {
          return failed({ kind: 'nothing-there', address: asked.address, what: `population of ${species} at this place and date` });
        }
        const web = life.value.web(spot);
        return web.ok ? populationFromWeb({ ...numbersHere.value, populations }, regionRecords(web.value)) : web;
      },
      near: (): Answer<readonly MindNow[]> => failed({ kind: 'part-not-in-yet', what: 'daily routes for live herds' }),
    });
  } };
}

import type { PlaceWeb } from '../../../../makers/life/biospheres';
import type { CensusAt } from './form';
import { groundEntries } from './ground/entries';
import { webEntries } from './web-forms';

export function censusOfWeb(web: PlaceWeb, yearPhase: number): CensusAt {
  const entries = [...webEntries(web, yearPhase), ...groundEntries(web, yearPhase)].filter(e => e.perM2 > 0).sort((a, b) => a.form.id < b.form.id ? -1 : 1);
  return { entries, why: entries.length ? web.stage : `${web.stage}: nothing lives here at this date` };
}

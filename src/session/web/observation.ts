import { catalogueOf } from '../../universe/catalogue/shared';
import { failed, succeeded } from '../../core/result';
import type { Answer, PlaceAsked } from '../../universe/address/faces';
import type { Eye } from '../../universe/ages/seen';
import { placeOf, type Sky } from '../../universe/catalogue';
import { WHOLE_UNIVERSE } from '../../universe/address/place-key';
import { catalogueCauses, recipeNow } from './recipe';
import type { Now } from '../../universe/time/now';
import { timeLimitWords, type DarkTime } from '../../universe/time/limit-words';
import type { WebRequest } from '../../universe/web/gives';
import { catalogueAddress } from '../../universe/catalogue/address';

export const outsideTime = (fault: DarkTime): Answer<never> =>
  failed({ kind: 'outside-law', law: 'cosmology', says: timeLimitWords(fault) });

export function galaxyPlace(sky: Sky, address: string, etaMpc: number): Answer<Eye['place']> {
  const at = catalogueAddress(address);
  if (!at.ok) return failed({ kind: 'nothing-there', address, what: 'Choose a galaxy in the catalogue' });
  const found = sky.recordNow(at.value, etaMpc);
  if (!found.ok) return failed({ kind: 'nothing-there', address, what: found.error.message });
  return succeeded(found.value.place);
}

export function observation({ seed, how, mode = 'everywhere', stoppedAt }: WebRequest) {
  const sky = catalogueOf(seed, catalogueCauses(how));
  return (asked: PlaceAsked): Answer<{ sky: Sky; now: Now; eye: Eye }> => {
    const stopped = mode === 'light-stopped' ? stoppedAt : undefined;
    if (mode === 'light-stopped' && !stopped) return failed({ kind: 'part-not-in-yet', what: 'The place and date where light stopped' });
    const moment = stopped?.moment ?? asked.moment;
    const now = recipeNow(how, moment, false);
    if (!now.ok) return outsideTime(now.error);
    // source: ages/seen.ts, a view of everywhere at one date takes no delay of light, so any origin gives the same web
    const origin = stopped ? succeeded(stopped.place) : mode === 'everywhere' && asked.address === WHOLE_UNIVERSE ? succeeded(placeOf([0, 0, 0])) : galaxyPlace(sky, asked.address, now.value.eta);
    if (!origin.ok) return origin;
    const eye: Eye = { mode, moment, place: origin.value, how, stoppedAt: stopped };
    return succeeded({ sky, now: now.value, eye });
  };
}

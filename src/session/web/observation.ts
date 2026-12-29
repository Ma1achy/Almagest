import { failed, succeeded } from '../../core/result';
import type { Answer, PlaceAsked } from '../../universe/address/faces';
import type { Eye } from '../../universe/ages/seen';
import { openCatalogue, type Sky } from '../../universe/catalogue';
import { galaxiesOf } from '../../universe/census/causes';
import { nowAt, timeLimitWords, type Now, type TimeLimitFault } from '../../universe/time/now';
import type { WebRequest } from '../../universe/web/gives';
import { catalogueAddress } from '../galaxy/scene';

export const outsideTime = (fault: TimeLimitFault): Answer<never> =>
  failed({ kind: 'outside-law', law: 'cosmology', says: timeLimitWords(fault) });

export function galaxyPlace(sky: Sky, address: string, etaMpc: number): Answer<Eye['place']> {
  const at = catalogueAddress(address);
  if (!at.ok) return failed({ kind: 'nothing-there', address, what: 'Choose a galaxy in the catalogue' });
  const found = sky.recordNow(at.value, etaMpc);
  if (!found.ok) return failed({ kind: 'nothing-there', address, what: found.error.message });
  return succeeded(found.value.place);
}

export function observation({ seed, how, mode = 'everywhere', stoppedAt }: WebRequest) {
  const sky = openCatalogue({ seed, causes: galaxiesOf(how) });
  return (asked: PlaceAsked): Answer<{ sky: Sky; now: Now; eye: Eye }> => {
    const stopped = mode === 'light-stopped' ? stoppedAt : undefined;
    if (mode === 'light-stopped' && !stopped) return failed({ kind: 'part-not-in-yet', what: 'The place and date where light stopped' });
    const moment = stopped?.moment ?? asked.moment;
    const now = nowAt(how, moment);
    if (!now.ok) return outsideTime(now.error);
    const origin = stopped ? succeeded(stopped.place) : galaxyPlace(sky, asked.address, now.value.eta);
    if (!origin.ok) return origin;
    const eye: Eye = { mode, moment, place: origin.value, how, stoppedAt: stopped };
    return succeeded({ sky, now: now.value, eye });
  };
}

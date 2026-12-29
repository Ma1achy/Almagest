import { BoundedMap } from '../../core/memory/cache';
import { failed } from '../../core/result';
import type { PlaceAsked, UniverseAsked } from '../../universe/address/faces';
import { placeParts } from '../../universe/address/place-key';
import { openCatalogue } from '../../universe/catalogue';
import { catalogueAddress } from '../../universe/catalogue/address';
import { galaxiesOf } from '../../universe/census/causes';
import { cosmologyIn } from '../../universe/common';
import { nowAt, timeLimitWords, type Now } from '../../universe/time/now';
import { FarStars } from './far';

export type StarQuestion = PlaceAsked & UniverseAsked;

const catalogues = new BoundedMap<string, FarStars>(3);

export function catalogueAt(seed: number, how: UniverseAsked['how'], now?: Now, moment?: PlaceAsked['moment']) {
  const key = JSON.stringify([seed, how, now?.eta, String(moment)]);
  return catalogues.getOrMake(key, () => {
    const sky = openCatalogue({ seed, causes: galaxiesOf(how) });
    return new FarStars(sky, seed, how, now, moment);
  });
}

export function starAtAddress({ address, seed, how, moment }: StarQuestion) {
  const parts = placeParts(address);
  if (!parts.ok || !parts.value.star) return failed({ kind: 'nothing-there', what: 'star', address });
  const home = catalogueAddress(parts.value.galaxy);
  if (!home.ok) return failed({ kind: 'nothing-there', what: 'catalogue galaxy', address });
  const now = nowAt(how, moment, cosmologyIn(how));
  if (!now.ok) return failed({ kind: 'outside-law', law: 'cosmology', says: timeLimitWords(now.error) });
  return catalogueAt(seed, how, now.value, moment).point(home.value, parts.value.star);
}

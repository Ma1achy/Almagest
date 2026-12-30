import type { PointCache } from './members';
import type { GalaxyDraw } from '../../session/galaxy/draw';
import { BoundedMap } from '../../core/memory/cache';
import { failed } from '../../core/result';
import type { Answer, PlaceAsked, UniverseAsked } from '../../universe/address/faces';
import { placeParts } from '../../universe/address/place-key';
import { openCatalogue, type Sky } from '../../universe/catalogue';
import { catalogueAddress } from '../../universe/catalogue/address';
import { galaxiesOf } from '../../universe/census/causes';
import { cosmologyIn } from '../../universe/common';
import { nowAt, timeLimitWords, type Now } from '../../universe/time/now';
import type { LocatedStar } from './field';
import { FarStars } from './far';

export type StarQuestion = PlaceAsked & UniverseAsked;
export type StarReading = { star: LocatedStar; unitPc: number };

const skies = new BoundedMap<string, Sky>(3);
const catalogues = new BoundedMap<string, FarStars>(3);

export function skyAt(seed: number, how: UniverseAsked['how']): Sky {
  return skies.getOrMake(JSON.stringify([seed, how]), () => openCatalogue({ seed, causes: galaxiesOf(how) }));
}

export function catalogueAt(seed: number, how: UniverseAsked['how'], now?: Now, moment?: PlaceAsked['moment']) {
  const key = JSON.stringify([seed, how, now?.eta, String(moment)]);
  return catalogues.getOrMake(key, () => new FarStars(skyAt(seed, how), seed, how, now, moment));
}

export function starAtAddress({ address, seed, how, moment }: StarQuestion, draw?: GalaxyDraw, cache?: PointCache): Answer<StarReading> {
  const parts = placeParts(address);
  if (!parts.ok || !parts.value.star) return failed({ kind: 'nothing-there', what: 'star', address });
  const home = catalogueAddress(parts.value.galaxy);
  if (!home.ok) return failed({ kind: 'nothing-there', what: 'catalogue galaxy', address });
  const now = nowAt(how, moment, cosmologyIn(how));
  if (!now.ok) return failed({ kind: 'outside-law', law: 'cosmology', says: timeLimitWords(now.error) });
  return catalogueAt(seed, how, now.value, parts.value.star[0] ? moment : undefined).point(home.value, parts.value.star, draw, cache);
}

import type { PointCache } from './members';
import type { GalaxyDraw } from '../../session/galaxy/draw';
import { BoundedMap } from '../../core/memory/cache';
import { failed, succeeded } from '../../core/result';
import type { Answer, PlaceAsked, UniverseAsked } from '../../universe/address/faces';
import { placeParts } from '../../universe/address/place-key';
import { openCatalogue, type Sky } from '../../universe/catalogue';
import { catalogueAddress } from '../../universe/catalogue/address';
import { galaxiesOf } from '../../universe/census/causes';
import { cosmologyIn } from '../../universe/common';
import { nowAt, timeLimitWords, type Now } from '../../universe/time/now';
import type { Address, GalaxyRecord } from '../../universe/interface';
import type { StarPlace } from '../../universe/address';
import type { LocatedStar } from './field';
import { FarStars } from './far';
import { inOwnCell } from '../../makers/cosmos/galaxy/subsystems/stars/starfield/tree/individuals';
import { isComposed } from '../../makers/cosmos/galaxy/scene/galaxy-spec';

export type StarQuestion = PlaceAsked & UniverseAsked;
export type StarReading = { star: LocatedStar; unitPc: number; unproven?: true };

const skies = new BoundedMap<string, Sky>(3);
const catalogues = new BoundedMap<string, FarStars>(3);

export function skyAt(seed: number, how: UniverseAsked['how']): Sky {
  return skies.getOrMake(JSON.stringify([seed, how]), () => openCatalogue({ seed, causes: galaxiesOf(how) }));
}

export function catalogueAt(seed: number, how: UniverseAsked['how'], now?: Now, moment?: PlaceAsked['moment']) {
  const key = JSON.stringify([seed, how, now?.eta, String(moment)]);
  return catalogues.getOrMake(key, () => new FarStars(skyAt(seed, how), seed, how, now, moment));
}

interface StarPath { home: Address; galaxy: string; star: StarPlace; now: Now }

export function galaxyPath({ address, how, moment }: StarQuestion): Answer<Pick<StarPath, 'home' | 'now'>> {
  const home = catalogueAddress(address);
  if (!home.ok) return failed({ kind: 'nothing-there', what: 'catalogue galaxy', address });
  const now = nowAt(how, moment, cosmologyIn(how));
  return now.ok ? succeeded({ home: home.value, now: now.value }) : failed({ kind: 'outside-law', law: 'cosmology', says: timeLimitWords(now.error) });
}

export function starPath({ seed, address, how, moment }: StarQuestion): Answer<StarPath> {
  const parts = placeParts(address);
  if (!parts.ok || !parts.value.star) return failed({ kind: 'nothing-there', what: 'star', address });
  const { galaxy, star } = parts.value, at = galaxyPath({ seed, how, moment, address: galaxy });
  return at.ok ? succeeded({ ...at.value, galaxy, star }) : at;
}

export function starAtAddress(ask: StarQuestion, draw?: GalaxyDraw, cache?: PointCache): Answer<StarReading> {
  const path = starPath(ask);
  if (!path.ok) return path;
  const { star, home, now } = path.value;
  return catalogueAt(ask.seed, ask.how, now, star[0] ? ask.moment : undefined).point(home, star, draw, cache);
}

export function starHere(ask: StarQuestion, draw?: GalaxyDraw, cache?: PointCache): Answer<StarReading> {
  const path = starPath(ask);
  if (!path.ok || draw || !inOwnCell(path.value.star)) return starAtAddress(ask, draw, cache);
  const { home, now } = path.value, found = skyAt(ask.seed, ask.how).recordNow(home, now.eta);
  return found.ok && !isComposed(catalogueAt(ask.seed, ask.how, now, ask.moment).paramsOf(found.value)) ? starOfCellAt(ask, found.value) : starAtAddress(ask, draw, cache);
}

export function starOfCellAt(ask: StarQuestion, record: GalaxyRecord): Answer<StarReading> {
  const path = starPath(ask);
  if (!path.ok) return path;
  const { star, now } = path.value, found = catalogueAt(ask.seed, ask.how, now, ask.moment).ofCell(record, star);
  return found ? succeeded({ ...found, unproven: true }) : failed({ kind: 'nothing-there', address: ask.address, what: 'star' });
}

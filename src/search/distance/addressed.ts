import type { PointCache } from './members';
import type { GalaxyDraw } from '../../session/galaxy/draw';
import { BoundedMap } from '../../core/memory/cache';
import { failed, succeeded } from '../../core/result';
import type { Answer, PlaceAsked, UniverseAsked } from '../../universe/address/faces';
import type { Sky } from '../../universe/catalogue';
import { catalogueOf } from '../../universe/catalogue/shared';
import { galaxiesOf } from '../../universe/census/causes';
import type { Now } from '../../universe/time/now';
import type { GalaxyRecord } from '../../universe/interface';
import type { LocatedStar } from './field';
import { FarStars } from './far';
import { starPath } from './known';
import { inOwnCell } from '../../makers/cosmos/galaxy/subsystems/stars/starfield/tree/individuals';
import { isComposed } from '../../makers/cosmos/galaxy/scene/galaxy-spec';

export type StarQuestion = PlaceAsked & UniverseAsked;
export type StarReading = { star: LocatedStar; unitPc: number; unproven?: true };

const catalogues = new BoundedMap<string, FarStars>(3);

export function skyAt(seed: number, how: UniverseAsked['how']): Sky {
  return catalogueOf(seed, galaxiesOf(how));
}

export function catalogueAt(seed: number, how: UniverseAsked['how'], now?: Now, moment?: PlaceAsked['moment']) {
  const key = JSON.stringify([seed, how, now?.eta, String(moment)]);
  return catalogues.getOrMake(key, () => new FarStars(skyAt(seed, how), seed, how, now, moment));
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
  return found.ok && !isComposed(catalogueAt(ask.seed, ask.how, now).paramsOf(found.value)) ? starOfCellAt(ask, found.value) : starAtAddress(ask, draw, cache);
}

export function starOfCellAt(ask: StarQuestion, record: GalaxyRecord): Answer<StarReading> {
  const path = starPath(ask);
  if (!path.ok) return path;
  const { star, now } = path.value, found = catalogueAt(ask.seed, ask.how, now).ofCell(record, star);
  return found ? succeeded({ ...found, unproven: true }) : failed({ kind: 'nothing-there', address: ask.address, what: 'star' });
}

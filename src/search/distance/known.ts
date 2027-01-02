import { failed, succeeded } from '../../core/result';
import { PC_PER_KPC } from '../../core/physics/frames/coordinates';
import { MILKY_WAY_KPC_PER_UNIT } from '../../makers/cosmos/galaxy/catalogue/milky-way';
import { theSun } from '../../session/galaxy/sun';
import { galaxySeed, type StarPlace } from '../../universe/address';
import type { Answer } from '../../universe/address/faces';
import { isHomeStar, isMilkyWay, REAL_SKY } from '../../universe/address/home';
import { placeParts } from '../../universe/address/place-key';
import { catalogueAddress } from '../../universe/catalogue/address';
import { cosmologyIn } from '../../universe/cosmology';
import type { Address } from '../../universe/interface';
import { nowAt, type Now } from '../../universe/time/now';
import { timeLimitWords } from '../../universe/time/limit-words';
import type { StarQuestion, StarReading } from './addressed';
import { starNote } from './notes';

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

export function laidStar(ask: StarQuestion): Answer<StarReading> | undefined {
  const path = starPath(ask);
  if (!path.ok || !isHomeStar(path.value.star)) return undefined;
  const { seed, how, address } = ask, { galaxy, home } = path.value;
  return isMilkyWay({ seed, how }, galaxy) ? succeeded({ star: theSun(galaxySeed(seed, home)), unitPc: MILKY_WAY_KPC_PER_UNIT * PC_PER_KPC })
    : failed({ kind: 'nothing-there', address, what: 'the Sun, which stands here only in a universe with ' + REAL_SKY });
}

// source: MEASURED in the bundle of 2 January 2027, the frame worker loads 1.5 MB for the ages and not 4.0, for the makers of galaxies stand behind the search and not behind a star that is laid or was read before; the hands hold them anyway, for they search
export function knownStar(ask: StarQuestion): Answer<StarReading> | undefined {
  const laid = laidStar(ask), noted = laid ? undefined : starNote(ask);
  return laid ?? (noted && succeeded(noted.reading));
}

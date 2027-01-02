import { BoundedMap } from '../../core/memory/cache';
import { failed, succeeded, unhandled, type Result } from '../../core/result';
import type { VerbAsk, VerbFault } from '../plug/contract';
import { catalogueAddress } from '../../universe/catalogue/address';
import { placeParts, WHOLE_UNIVERSE } from '../../universe/address/place-key';
import { ageRefusal } from '../../universe/ages/addressed';
import { momentFromDeltaGyr } from '../../universe/ages/cosmic-time';
import { stateAt, type AgeAddress, type AgeFault } from '../../universe/ages/face';
import { kinOf, type Kin } from '../../universe/ages/galaxy';
import { seenAt } from '../../universe/ages/seen';
import { catalogueKey } from '../../universe/catalogue/key';
import { openCatalogue, type Sky } from '../../universe/catalogue';
import { read, written, type Moment } from '../../universe/time/clock';
import { elapsedGyr, timeLimitWords } from '../../universe/time/now';
import { NONE, type Common } from '../../universe/common';
import { galaxiesOf } from '../../universe/census/causes';
import type { Address, Place } from '../../universe/interface';
import { observationEye } from './observer';
import { ageReading } from './reading';

const MOST_GYR = 290;
const skies = new BoundedMap<string, Sky>(4);
function skyOf(seed: number, how: Common): Sky {
  const causes = galaxiesOf(how), key = catalogueKey(seed, causes);
  let sky = skies.get(key);
  if (!sky) skies.set(key, sky = openCatalogue({ seed, causes }));
  return sky;
}
export function galaxyAt(seed: number, address: string, how: Common = NONE): Kin | null {
  const at = catalogueAddress(address), kin = at.ok && kinOf(skyOf(seed, how), at.value);
  return kin && kin.ok ? kin.value : null;
}

function saysOf(error: AgeFault): string {
  switch (error.kind) {
    case 'before-beginning':
    case 'beyond-law': return timeLimitWords(error);
    case 'not-in-yet': return `Not in yet: ${error.what}`;
    case 'address-not-found': return error.why;
    case 'no-reader': return error.message;
    case 'body-not-found': return `There is no body ${error.body} here`;
    default: return unhandled(error);
  }
}
const refusedWith = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say });
function seenFrom(sky: Sky, from: Address, ask: VerbAsk, key: string): Result<object, VerbFault> {
  const { how, moment: now } = ask, at = catalogueAddress(key);
  if (!at.ok) return refusedWith(`${key} is not the address of a galaxy`);
  const eye = observationEye(ask, (moment): Result<Place, VerbFault> => {
    const own = stateAt({ sky, address: from, how }, moment);
    if (!own.ok) return ageRefusal(own.error, ask.address ?? key);
    const place = own.value.galaxy?.record?.place;
    return place ? succeeded(place) : refusedWith('The observing galaxy has no place at this date');
  });
  if (!eye.ok) return eye;
  const there = stateAt({ sky, address: at.value, how }, now);
  if (!there.ok) return ageRefusal(there.error, key);
  const anchor = eye.value.stoppedAt?.moment ?? now;
  const target = anchor === now ? there : stateAt({ sky, address: at.value, how }, anchor);
  if (!target.ok) return ageRefusal(target.error, key);
  const place = target.value.galaxy?.record?.place;
  if (!place) return refusedWith('The target galaxy has no place at the observing date');
  const moment = seenAt(place, eye.value);
  if (!moment.ok) return refusedWith(saysOf(moment.error));
  const seen = stateAt({ sky, address: at.value, how }, moment.value);
  return seen.ok ? succeeded({
    mode: eye.value.mode,
    seenMoment: written(moment.value),
    lightGyr: elapsedGyr(anchor - moment.value),
    seen: ageReading(seen.value, key, now),
    now: ageReading(there.value, key, now),
  }) : ageRefusal(seen.error, key);
}

export async function agesAsked(ask: VerbAsk): Promise<Result<object, VerbFault>> {
  const [question = 'now', first, second] = ask.args, { moment: now, how, seed, system } = ask, galaxy = question === 'galaxy' || question === 'seen';
  if (question === 'place') return placedAge(ask, first);
  if (question === 'universe') return placedAge(ask, WHOLE_UNIVERSE);
  const later = question === 'at' || question === 'galaxy' ? Number(first ?? 0) : 0, body = question === 'at' ? second : galaxy ? undefined : first;
  if (!Number.isFinite(later) || Math.abs(later) > MOST_GYR || question === 'seen' && !first) return refusedWith(`Use ages now [body], ages at GYR [body], ages galaxy [GYR] or ages seen GALAXY; GYR are billions of years from now, up to ${MOST_GYR}`);
  if (galaxy) {
    const parts = placeParts(ask.address ?? ''), at = catalogueAddress(parts.ok ? parts.value.galaxy : '');
    if (!at.ok) return refusedWith('No galaxy is shown yet. Ask again');
    if (question === 'seen') return seenFrom(skyOf(seed, how), at.value, ask, first!);
    return tell({ sky: skyOf(seed, how), address: at.value, how }, ask.address!, now, later);
  }
  return system ? tell({ spec: system.spec, ...body && { body } }, `system-${system.spec.seed}${body ? `/${body}` : ''}`, now, later) : refusedWith('Visit a star first with go star, or ask ages galaxy');
}

async function placedAge(ask: VerbAsk, address?: string): Promise<Result<object, VerbFault>> {
  if (address === undefined) return refusedWith('Give a place address');
  const moment = ask.flags.moment === undefined ? succeeded(ask.moment) : read(ask.flags.moment);
  if (!moment.ok) return refusedWith(moment.error.message);
  const ages = await ask.take('ages');
  if (!ages.ok) return ages;
  const found = await ages.value.of({ address, moment: moment.value });
  return found.ok ? succeeded(ageReading(found.value, address, moment.value)) : found;
}

function tell(of: AgeAddress, address: string, now: Moment, laterGyr: number): Result<object, VerbFault> {
  const told = stateAt(of, now + momentFromDeltaGyr(laterGyr));
  return told.ok ? succeeded(ageReading(told.value, address, now)) : refusedWith(saysOf(told.error));
}

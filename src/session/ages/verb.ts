import { failed, succeeded, type Result } from '../../core/result';
import type { VerbAsk, VerbFault } from '../plug/contract';
import { catalogueAddress } from '../galaxy/scene';
import { momentFromDeltaGyr } from '../../universe/ages/cosmic-time';
import { stateAt, type AgeAddress, type AgeFault, type AgeState } from '../../universe/ages/face';
import { kinOf, type Kin } from '../../universe/ages/galaxy';
import { seenAt } from '../../universe/ages/seen';
import { openCatalogue, type Sky } from '../../universe/catalogue';
import { written, type Moment } from '../../universe/time/clock';
import { elapsedGyr } from '../../universe/time/now';
import type { Address } from '../../universe/interface';
import { AU, SUN_KG } from '../../universe/systems/record';

const MOST_GYR = 290;
const skies = new Map<number, Sky>();
function skyOf(seed: number): Sky {
  let sky = skies.get(seed);
  if (!sky) skies.set(seed, sky = openCatalogue({ seed }));
  return sky;
}
export function galaxyAt(seed: number, address: string): Kin | null {
  const at = catalogueAddress(address), kin = at.ok && kinOf(skyOf(seed), at.value);
  return kin && kin.ok ? kin.value : null;
}

function saysOf(error: AgeFault): string {
  switch (error.kind) {
    case 'before-beginning': return 'That is before the universe began';
    case 'beyond-law': return `The laws here hold from ${error.validFromGyr.toPrecision(3)} to ${error.validToGyr.toPrecision(3)} billion years`;
    case 'not-in-yet': return `Not in yet: ${error.what}`;
    case 'address-not-found': return 'There is no galaxy at that address';
    case 'body-not-found': return `There is no body ${error.body} here`;
  }
}
const NOT_IN = ['what this page draws stands at today\'s age: these states are told, not drawn'];

function plain({ born, changes, star, body, system, galaxy, ...state }: AgeState, address: string, now: bigint) {
  const g = galaxy?.record?.galaxy, dates = changes.map(({ what, moment, why }) => ({ what, inGyr: elapsedGyr(moment - now), moment: written(moment), why }));
  return {
    address, ...state, born: written(born),
    ...star && { star: { massSuns: star.massSuns, radiusSuns: star.radiusSuns, temperatureK: star.temperatureK, lightSuns: star.luminositySuns, losesSunsAYear: star.massLossSunsPerYr } },
    ...body && !star && { world: { make: body.make, massKg: body.mass, warmthK: body.warmth, ...body.orbit && { orbitM: body.orbit.a, oval: body.orbit.e } } },
    ...system && { system: { bodies: system.system.bodies.length, gone: [...system.gone.keys()], starSuns: system.system.bodies.filter(b => b.kind === 'star').map(b => b.mass / SUN_KG), waterAu: system.water, farthestAu: Math.max(0, ...system.system.bodies.map(b => b.about && b.kind === 'planet' ? b.orbit!.a / AU : 0)) } },
    ...g && { galaxy: { kind: g.kind, starsSuns: g.stars, haloSuns: g.halo, birthsSunsAYear: g.sfr, gasSuns: g.hi + g.h2, light: g.light } },
    dates, notIn: NOT_IN,
  };
}

const refusedWith = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say });
function seenFrom(sky: Sky, from: Address, { how, moment: now }: VerbAsk, key: string): Result<object, VerbFault> {
  const at = catalogueAddress(key), here = stateAt({ sky, address: from, how }, now);
  if (!at.ok) return refusedWith(`${key} is not the address of a galaxy`);
  const there = stateAt({ sky, address: at.value, how }, now);
  if (!here.ok) return refusedWith(saysOf(here.error));
  if (!there.ok) return refusedWith(saysOf(there.error));
  const [mine, its] = [here, there].map(s => s.value.galaxy?.record?.place);
  if (!mine || !its) return refusedWith('One of the two galaxies has no place now');
  const moment = seenAt(its, { mode: 'light-running', moment: now, place: mine, how });
  if (!moment.ok) return refusedWith(saysOf(moment.error));
  const seen = stateAt({ sky, address: at.value, how }, moment.value);
  return seen.ok ? succeeded({ lightGyr: elapsedGyr(now - moment.value), seen: plain(seen.value, key, now), now: plain(there.value, key, now) }) : refusedWith(saysOf(seen.error));
}

export function agesAsked(ask: VerbAsk): Result<object, VerbFault> {
  const [question = 'now', first, second] = ask.args, { moment: now, how, seed, system } = ask, galaxy = question === 'galaxy' || question === 'seen';
  const later = question === 'at' || question === 'galaxy' ? Number(first ?? 0) : 0, body = question === 'at' ? second : galaxy ? undefined : first;
  if (!Number.isFinite(later) || Math.abs(later) > MOST_GYR || question === 'seen' && !first) return refusedWith(`Use ages now [body], ages at GYR [body], ages galaxy [GYR] or ages seen GALAXY; GYR are billions of years from now, up to ${MOST_GYR}`);
  if (galaxy) {
    const at = catalogueAddress(ask.address ?? '');
    if (!at.ok) return refusedWith('No galaxy is shown yet. Ask again');
    if (question === 'seen') return seenFrom(skyOf(seed), at.value, ask, first!);
    return tell({ sky: skyOf(seed), address: at.value, how }, ask.address!, now, later);
  }
  return system ? tell({ spec: system.spec, ...body && { body } }, `system-${system.spec.seed}${body ? `/${body}` : ''}`, now, later) : refusedWith('Visit a star first with go star, or ask ages galaxy');
}
function tell(of: AgeAddress, address: string, now: Moment, laterGyr: number): Result<object, VerbFault> {
  const told = stateAt(of, now + momentFromDeltaGyr(laterGyr));
  return told.ok ? succeeded(plain(told.value, address, now)) : refusedWith(saysOf(told.error));
}

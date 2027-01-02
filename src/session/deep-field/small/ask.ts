import { failed, succeeded, unhandled, type Result } from '../../../core/result';
import { gravityM3KgS2 as G } from '../../../core/physics/orbits/period';
import { magnitude } from '../../../core/math/vec';
import { formOf } from '../../../makers/cosmos/small-bodies/form';
import { beltSummary, ringPiecesSummary, smallBodyOf } from '../../../makers/cosmos/small-bodies/population';
import { isNumber } from '../../../names/number';
import { addressed } from '../../../names';
import { placeKey, placeParts, WITHIN } from '../../../universe/address/place-key';
import { datedSystemAt } from '../../../universe/systems/dated';
import { AU } from '../../../universe/systems/record';
import type { VerbAsk, VerbFault } from '../../plug/contract';
import { findSmall } from './find';
import { smallNames } from './names';
import { smallThingAt, type Asked, type SmallThing } from './things';
import { wanderersNear } from './wanderers';

// source: OURS, the nearest wanderers a list shows
const LISTED = 5;
const usage = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say });

export function starOf(address: string): string {
  const parts = placeParts(address);
  return parts.ok && parts.value.star ? placeKey({ galaxy: parts.value.galaxy, star: parts.value.star }) : address;
}

export async function thingNamed(asked: Asked, words: string): Promise<Result<SmallThing, VerbFault>> {
  const read = isNumber(words) ? addressed(words) : succeeded(words);
  if (!read.ok) return read;
  if (read.value.includes(WITHIN)) return smallThingAt({ ...asked, address: read.value });
  const found = await findSmall(asked, read.value);
  if (!found.ok) return found;
  const [first, ...others] = found.value;
  if (!first) return usage(`Nothing small or dark called ${words} here. Run small list`);
  return others.length ? usage(`Several are called ${words}. Give an address: ${found.value.map(thing => thing.address).join(' ')}`) : succeeded(first);
}

function numbersOf(thing: SmallThing) {
  const gravityMS2 = G * thing.massKg / (thing.radiusM * thing.radiusM);
  const base = { address: thing.address, name: thing.name, kind: thing.kind, radiusM: thing.radiusM, massKg: thing.massKg, gravityMS2 };
  if (thing.kind === 'free world') {
    const { surfaceTemperatureK, ageGyr, moons } = thing.world;
    return { ...base, temperatureK: surfaceTemperatureK, ageGyr, moons: moons.length, atGalaxyUnits: thing.atGalaxyUnits };
  }
  const where = { ...base, posM: thing.posM, velMs: thing.velMs };
  if (thing.kind === 'comet') {
    const body = thing.system.bodies.find(body => body.id === thing.id)!, { form, stuff } = smallBodyOf(thing.system, body);
    return { ...where, stuff, shape: form.sort, blockShare: form.blocks };
  }
  const form = formOf(thing.piece.small);
  return { ...where, stuff: thing.piece.stuff, dayS: thing.piece.small.dayS, shape: form.sort, blockShare: form.blocks };
}

export function causesOf(thing: SmallThing): Result<readonly string[], VerbFault> {
  switch (thing.kind) {
    case 'free world': {
      const { origin, ageGyr, internalHeatWm2, surfaceTemperatureK } = thing.world;
      return succeeded([`It has no star: ${origin}, ${ageGyr.toPrecision(3)} Gyr ago`, `Its own heat, ${internalHeatWm2.toPrecision(3)} W/m2, holds it at ${surfaceTemperatureK.toFixed(0)} K`]);
    }
    case 'belt block': {
      const { beltId, index, warmthK, stuff } = thing.piece, belt = thing.system.belts.find(belt => belt.id === beltId)!;
      const { count, largestM } = beltSummary(thing.system, belt);
      return succeeded([`Block ${index + 1} by size of ${count} in ${belt.name} between ${(belt.inner / AU).toPrecision(3)} and ${(belt.outer / AU).toPrecision(3)} au`,
        `Collisions grind a belt so that the largest, ${largestM.toFixed(0)} m, leads a power law of sizes`, `At ${warmthK.toFixed(0)} K it is of kind ${stuff}`]);
    }
    case 'ring piece': {
      const host = thing.system.bodies.find(body => body.id === thing.host)!, ring = host.ring!, summary = ringPiecesSummary(host);
      return succeeded([`One of ${summary.ok ? summary.value.count : 0} pieces over 20 m in a ring from ${(ring.inner / host.radius).toPrecision(3)} to ${(ring.outer / host.radius).toPrecision(3)} radii`,
        `Inside that distance the tide keeps the stuff from gathering into a moon`, `It goes round ${(thing.piece.orbit.a / host.radius).toPrecision(3)} radii out and is of kind ${thing.piece.stuff}`]);
    }
    case 'comet': {
      const activity = thing.debris.activity(thing.id);
      if (!activity.ok) return activity;
      const { distanceAu, iceK, gasKgS, dustKgS, tails } = activity.value;
      return succeeded([`At ${distanceAu.toPrecision(3)} au its ice stands at ${iceK.toFixed(0)} K and gives ${gasKgS.toPrecision(3)} kg/s of gas and ${dustKgS.toPrecision(3)} kg/s of dust`,
        `The stellar wind takes the ions away from the star, leaning ${(tails.ionAberrationRad * 180 / Math.PI).toPrecision(3)} degrees behind the motion`, `Light pushes the dust into a curved tail`]);
    }
    default: return unhandled(thing);
  }
}

async function listed(asked: Asked): Promise<Result<unknown, VerbFault>> {
  const star = starOf(asked.address), parts = placeParts(star);
  if (!parts.ok || !parts.value.star) return usage('Visit a star first with go star, or give its address');
  const dated = await datedSystemAt(asked.take, { address: star, moment: asked.moment });
  if (!dated.ok) return dated;
  const near = await wanderersNear(asked.seed, asked.how, star, asked.moment);
  if (!near.ok) return near;
  const { system } = dated.value.dated, names = smallNames(asked.seed, parts.value.galaxy, system);
  return succeeded({
    address: star,
    belts: system.belts.map(belt => ({ name: names.belt(belt.id), ...beltSummary(system, belt) })),
    rings: system.bodies.flatMap(body => { const summary = ringPiecesSummary(body); return summary.ok ? [{ name: names.body(body.id), ...summary.value }] : []; }),
    comets: system.bodies.filter(body => body.kind === 'comet').map(body => ({ name: names.body(body.id), address: placeKey({ ...dated.value.place, body: body.id }) })),
    wanderers: near.value.slice(0, LISTED).map(({ world, address, distancePc }) => ({ name: names.freeWorld(world.seed), address, distancePc })),
  });
}

export async function askSmall({ args, seed, how, moment, address, take }: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const [action = '', ...words] = args, name = words.join(' ');
  if (action === 'list') {
    const at = name ? addressed(name) : succeeded(address ?? '');
    return at.ok ? listed({ address: at.value, moment, seed, how, take }) : at;
  }
  if (!name) return usage('Use small list, small find NAME, small at NAME or small why NAME');
  const asked: Asked = { address: address ?? '', moment, seed, how, take };
  if (action === 'find') {
    const found = await findSmall(asked, name);
    if (!found.ok) return found;
    const matches = found.value.map(thing => ({ address: thing.address, name: thing.name, kind: thing.kind }));
    return succeeded({ address: asked.address, moment, matches, marks: matches.map(({ address, name }) => ({ address, label: name, moment })) });
  }
  const thing = await thingNamed(asked, name);
  if (!thing.ok) return thing;
  if (action === 'at') {
    const numbers = numbersOf(thing.value);
    return succeeded('posM' in numbers ? { ...numbers, fromStarAu: magnitude(numbers.posM) / AU } : numbers);
  }
  if (action !== 'why') return usage('Use small list, find, at or why');
  const causes = causesOf(thing.value);
  return causes.ok ? succeeded({ address: thing.value.address, name: thing.value.name, causes: causes.value }) : causes;
}

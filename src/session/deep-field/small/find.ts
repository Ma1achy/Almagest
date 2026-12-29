import { failed, succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { datedSystemAt } from '../../../universe/systems/dated';
import { debrisAddress } from '../../../universe/systems/debris-address';
import { plain, smallNames } from './names';
import { smallThingAt, type Asked, type SmallThing } from './things';
import { wanderersNear } from './wanderers';

const RING = /^(.+) ring (\d+)$/, NUMBERED = /^(.+) (\d+)$/;

export async function smallAddresses(asked: Asked, words: string): Promise<Answer<readonly string[]>> {
  const parts = placeParts(asked.address);
  if (!parts.ok || !parts.value.star) return failed({ kind: 'nothing-there', address: asked.address, what: 'a star to search from' });
  const place = { galaxy: parts.value.galaxy, star: parts.value.star };
  const wanted = plain(words);
  if (wanted.startsWith('wanderer ')) {
    const near = await wanderersNear(asked.seed, asked.how, placeKey(place), asked.moment);
    if (!near.ok) return near;
    const names = smallNames(asked.seed, place.galaxy);
    return succeeded(near.value.filter(found => plain(names.freeWorld(found.world.seed)) === wanted).map(found => found.address));
  }
  const dated = await datedSystemAt(asked.take, { address: placeKey(place), moment: asked.moment });
  if (!dated.ok) return dated;
  const { system } = dated.value.dated, names = smallNames(asked.seed, place.galaxy, system);
  const hosts = (name: string) => system.bodies.filter(body => body.ring && [names.body(body.id), body.name, body.id].some(each => plain(each) === name));
  const comets = (name: string) => system.bodies.filter(body => body.kind === 'comet' && [names.body(body.id), body.name, body.id].some(each => plain(each) === name));
  const belts = (name: string) => system.belts.filter(belt => [names.belt(belt.id), belt.name, belt.id].some(each => plain(each) === name));
  const ring = RING.exec(wanted);
  if (ring) return succeeded(hosts(ring[1]!).map(body => debrisAddress(place, 'ring', body.id, Number(ring[2]) - 1)));
  const whole = comets(wanted);
  if (whole.length) return succeeded(whole.map(body => placeKey({ ...place, body: body.id })));
  const numbered = NUMBERED.exec(wanted);
  return succeeded(numbered ? belts(numbered[1]!).map(belt => debrisAddress(place, 'belt', belt.id, Number(numbered[2]) - 1)) : []);
}

export async function findSmall(asked: Asked, words: string): Promise<Answer<readonly SmallThing[]>> {
  const addresses = await smallAddresses(asked, words);
  if (!addresses.ok) return addresses;
  const things: SmallThing[] = [];
  for (const address of addresses.value) {
    const thing = await smallThingAt({ ...asked, address });
    if (thing.ok) things.push(thing.value);
    else if (thing.error.kind !== 'nothing-there') return thing;
  }
  return succeeded(things);
}

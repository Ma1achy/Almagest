import { unit } from '../../../../../core/math/vec';
import { byName } from '../../../../../core/random/chain';
import { failed } from '../../../../../core/result';
import type { Answer, PlaceAsked, Take } from '../../../../../universe/address/faces';
import { placeKey, placeParts } from '../../../../../universe/address/place-key';
import { berthOf, type BerthReading } from './berth';
import { aboard } from './loads';
import { BOATS } from './boats';

interface BoatAsk {
  readonly address: string | null;
  readonly moment: PlaceAsked['moment'];
  readonly seed: number;
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly take: Take;
}

export async function boatAsked(ask: BoatAsk): Promise<Answer<BerthReading>> {
  const address = ask.flags.address ?? ask.address;
  const [design, xText, yText, zText, cellText, loadText] = ask.args;
  const x = Number(xText), y = Number(yText), z = Number(zText), cellM = Number(cellText), cargoKg = Number(loadText);
  const length = Math.hypot(x, y, z);
  const cargoAtM = ask.flags.centre?.split(',').map(Number);
  if (cargoKg > 0 && (cargoAtM?.length !== 3 || !cargoAtM.every(Number.isFinite))) {
    return failed({ kind: 'outside-law', law: 'boat cargo', says: 'Give the cargo centre in metres along, across and above the hull.' });
  }
  const parts = address && placeParts(address);
  if (!address || !parts || !parts.ok || !parts.value.body || ![x, y, z, cellM, cargoKg].every(Number.isFinite)
    || !(length > 0 && Number.isFinite(length)) || cellM <= 0 || cargoKg < 0) {
    return failed({ kind: 'outside-law', law: 'boat berth', says: 'Give a world, a direction, cell size in metres and cargo in kilograms.' });
  }
  if (!design || !Object.hasOwn(BOATS, design)) {
    return failed({ kind: 'part-not-in-yet', what: 'that boat design' });
  }
  const { galaxy, star, body } = parts.value;
  const world = { address: placeKey({ galaxy, star, body }), moment: ask.moment };
  const waters = await ask.take('waters');
  if (!waters.ok) return waters;
  const opened = await waters.value.of(world);
  if (!opened.ok) return opened;
  const water = opened.value.at({ direction: unit([x, y, z]), cellM });
  if (!water.ok) return water;
  const peoples = await ask.take('peoples');
  if (!peoples.ok) return peoples;
  const people = await peoples.value.of(world);
  if (!people.ok) return people;

  const boat = BOATS[design]!(byName(ask.seed, 'individual', world.address + '/' + design), 0);
  const loaded = [...boat.fittings()];
  if (cargoAtM && cargoKg) loaded.push(aboard('store', 'added cargo', cargoKg, [cargoAtM[0]!, cargoAtM[1]!, cargoAtM[2]!]));
  return berthOf(boat.body, loaded,
    water.value, people.value.people.causes.gravityMs2, address);
}

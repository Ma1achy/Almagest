import { failed, succeeded } from '../../../core/result';
import type { FarmFoodEvent, FarmFoodLog, FarmFoodSupply } from '../../../makers/built/farmland/gives';
import type { WorldCivilisation } from '../../../makers/built/settlements/world';
import type { Answer, Take, PlaceAsked } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { read, type Moment } from '../../../universe/time/clock';
import { atPlace } from '../../run/fields/addressed';

export const FOOD_COUNT = '@infrastructure.foodCount';

const wrong = (says: string): Answer<never> => failed({ kind: 'outside-law', law: 'food count', says } as const);
const grams = (word: string | undefined) => word && /^\d+$/.test(word) ? BigInt(word) : undefined;

export function foodCount(region: string, from: Moment, value: string): Answer<FarmFoodLog> {
  const parts = placeParts(region);
  if (!parts.ok || !parts.value.thing) return wrong('Choose a farm region.');
  const [stores, ...lines] = value.trim().split(',');
  const [openingG, capacityG, ...extra] = stores!.trim().split(/\s+/).map(grams);
  if (openingG === undefined || capacityG === undefined || openingG > capacityG || extra.length) {
    return wrong('Give the opening mass and capacity in whole grams, with enough room for the food.');
  }
  const events: FarmFoodEvent[] = [];
  for (const [i, line] of lines.entries()) {
    const [kind, quantity, field, speciesId, ...rest] = line.trim().split(/\s+/);
    const massG = grams(quantity);
    if (massG === undefined || rest.length) return wrong('Give each movement and its mass in whole grams.');
    const movement = { id: String(i), massG, moment: from };
    if (kind === 'harvest' && field && /^\d+\/\d+(?:\/\d+)?$/.test(field) && speciesId) {
      const thing = `${parts.value.thing}/farmland/${field}`;
      events.push({ ...movement, kind, field: placeKey({ ...parts.value, thing }), speciesId });
    } else if ((kind === 'arrival' || kind === 'departure' || kind === 'ration' || kind === 'loss') && !field) {
      events.push({ ...movement, kind });
    } else return wrong('Give an arrival, departure, ration or loss, or a harvest with its field number and species.');
  }
  return succeeded({ openingG, capacityG, from, events });
}

export async function countAt(take: Take, asked: PlaceAsked, key: string, what: string): Promise<Answer<string>> {
  const changed = await atPlace(take, 'changes', asked);
  if (!changed.ok) return changed;
  const missing = failed({ kind: 'part-not-in-yet' as const, what: what + ' at this date for ' + asked.address });
  const count = changed.value.records.find(item => item.field === key);
  if (!count) return missing;
  const since = read(count.since);
  if (!since.ok) return failed({ kind: 'outside-law', law: what, says: since.error.message });
  if (since.value !== asked.moment) return missing;
  return count.op === 'set' && typeof count.value === 'string' ? succeeded(count.value)
    : failed({ kind: 'outside-law', law: what, says: 'Record the measured quantities as text.' });
}

export async function foodStores(take: Take, world: WorldCivilisation): Promise<FarmFoodSupply> {
  const stores = new Map<string, Answer<FarmFoodLog>>();
  const moment = world.snapshot.moment;
  for (const { regionAddress: address } of world.regions) {
    const count = await countAt(take, { address, moment }, FOOD_COUNT, 'a food count');
    stores.set(address, count.ok ? foodCount(address, moment, count.value) : count);
  }
  return { foodLog: address => stores.get(address) ?? failed({ kind: 'nothing-there', address, what: 'a farm region' }) };
}

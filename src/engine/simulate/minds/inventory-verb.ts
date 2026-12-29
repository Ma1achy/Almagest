import { failed, succeeded, type Result } from '../../../core/result';
import type { AnimalGroup } from '../../../makers/life/minds/inventory';
import type { Answer, AnswerFault, Take } from '../../../universe/address/faces';
import { placeParts } from '../../../universe/address/place-key';
import type { Moment } from '../../../universe/time/clock';
import { atPlace } from '../../run/fields/addressed';

const groupFacts = ({ address, groupIndex, count, population }: AnimalGroup) => ({
  address, groupIndex, count, species: population.speciesId, name: population.name, massKg: population.massKg,
});

interface InventoryAsk {
  readonly args: readonly string[];
  readonly address: string | null;
  readonly flags: Readonly<Record<string, string>>;
  readonly moment: Moment;
  readonly take: Take;
}
type InventoryFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export async function readInventory({ args: [action, first, second, third], address, flags, moment, take }: InventoryAsk): Promise<Result<object, InventoryFault>> {
  const where = action === 'why' ? first : flags.address ?? address;
  if (!where) return failed({ kind: 'usage', say: 'Give a world or animal address.' });
  const place = placeParts(where);
  if (!place.ok || !place.value.body || action === 'why' && (!place.value.thing || !place.value.ground)) {
    return failed({ kind: 'usage', say: 'Give a world address for groups or a herd or animal address for why.' });
  }
  const minds = await atPlace(take, 'minds', { address: where, moment });
  if (!minds.ok) return minds;
  if (!minds.value.inventory) return failed({ kind: 'part-not-in-yet', what: 'addressed animal census' });
  const { ground, thing } = place.value;
  const inventory = await minds.value.inventory(ground ?? { direction: [Number(first), Number(second), Number(third)], cellM: 1 });
  if (!inventory.ok) return inventory;
  const { groups, ...area } = inventory.value;
  if (action === 'groups') return succeeded({ ...area, groups: groups.map(groupFacts) });
  const slot = Number(thing?.split('/').at(-1));
  for (const group of groups) {
    if (group.address === where) return animalFacts(group);
    if (Number.isSafeInteger(slot) && slot >= 0 && slot < group.count && group.memberAddress(slot) === where) {
      return animalFacts(group, slot);
    }
  }
  return failed({ kind: 'nothing-there', address: where, what: 'an animal or herd in the local census at this date' });
}

function animalFacts(group: AnimalGroup, slot?: number): Answer<object> {
  const { population } = group;
  return succeeded({
    ...groupFacts(group), group: group.address, ...slot !== undefined && { address: group.memberAddress(slot), slot },
    foods: population.foods, shelter: population.shelterIds, homeRangeM2: population.homeRangeM2,
    expectedCount: population.expectedCount,
    why: 'The local life web supplies the expected population, diet and group size.',
  });
}

import { succeeded } from '../../../core/result';
import type { Answer, Take } from '../../../universe/address/faces';
import { placeParts } from '../../../universe/address/place-key';
import type { Moment } from '../../../universe/time/clock';
import { atPlace } from '../../run/fields/addressed';
import { censusMark } from './census-mark';

const ROUTES = 'Daily routes for live herds are not in yet.';

export async function mindHealth(address: string | null, moment: Moment, take?: Take): Promise<Answer<string>> {
  if (!take || !address) return succeeded(`Animal census tiles are addressable. ${ROUTES}`);
  const parts = placeParts(address);
  if (!parts.ok || !parts.value.ground) return succeeded(`Use a census tile address to check its represented count. ${ROUTES}`);
  const minds = await atPlace(take, 'minds', { address, moment });
  if (!minds.ok) return minds;
  if (!minds.value.inventory) return succeeded(`Addressed animal census is not in yet. ${ROUTES}`);
  const inventory = await minds.value.inventory(parts.value.ground);
  if (!inventory.ok) return inventory;
  const mark = censusMark(inventory.value);
  return mark.ok ? succeeded(`The groups represent all ${mark.value.represented} animals in the tile census. ${ROUTES}`) : mark;
}

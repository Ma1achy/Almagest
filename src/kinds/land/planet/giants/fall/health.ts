import type { Take } from '../../../../../universe/address/faces';
import type { Moment } from '../../../../../universe/time/clock';
import { decksAt } from './sample';
import { directionOf, fallingAt } from './verb';

export async function fallHealth(address: string, moment: Moment, take: Take) {
  const falling = await fallingAt(take, address, moment);
  if (!falling.ok) return falling.error.kind === 'nothing-there' ? undefined : { of: 'fall', state: 'fails' as const, says: falling.error.kind };
  const decks = decksAt(falling.value, directionOf(0, 0), moment);
  const ordered = decks.every(deck => deck.thicknessM > 0 && deck.extinctionPerKm >= 0 && deck.baseBar > 0);
  return {
    of: 'fall', state: ordered ? 'healthy' as const : 'fails' as const,
    says: decks.length ? decks.map(deck => `${deck.gas} from ${deck.baseBar.toPrecision(2)} bar`).join(', ') : 'No cloud deck in the mean weather',
    next: 'fall ' + address,
  };
}

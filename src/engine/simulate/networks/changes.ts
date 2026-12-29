import { failed, succeeded } from '../../../core/result';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import { read } from '../../../universe/time/clock';
import { atPlace } from '../../run/fields/addressed';

export const CLOSED_LINK = '@infrastructure.closedLink';

export async function closedLinksAt(take: Take, asked: PlaceAsked): Promise<Answer<ReadonlySet<string>>> {
  const changed = await atPlace(take, 'changes', asked);
  if (!changed.ok) return changed;
  const closed = new Set<string>();
  for (const entry of changed.value.records) {
    if (entry.field !== CLOSED_LINK) continue;
    const since = read(entry.since);
    if (!since.ok) return failed({ kind: 'outside-law', law: 'network closure date', says: since.error.message });
    if (since.value > asked.moment) continue;
    const link = entry.value;
    if (entry.op !== 'set' || typeof link !== 'string' || !link) {
      return failed({ kind: 'outside-law', law: 'network closure', says: 'Choose a network link to close.' });
    }
    closed.add(link);
  }
  return succeeded(closed);
}

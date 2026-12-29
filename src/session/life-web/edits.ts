import { failed, succeeded } from '../../core/result';
import type { LifeChange } from '../../makers/life/biospheres';
import type { Changes } from '../../names/change/gives';
import type { Answer } from '../../universe/address/faces';
import { read } from '../../universe/time/clock';

export const EXTINCTION = '@life-web.extinct';

export function lifeEdits({ records }: Changes): Answer<readonly LifeChange[]> {
  const edits: LifeChange[] = [];
  for (const record of records) {
    if (record.field !== EXTINCTION) continue;
    const since = read(record.since);
    if (!since.ok) return failed({ kind: 'outside-law', law: EXTINCTION, says: since.error.message });
    if (typeof record.value !== 'string' || !record.value.trim()) {
      return failed({ kind: 'outside-law', law: EXTINCTION, says: 'Give a species ID from the life web' });
    }
    edits.push({ kind: 'extinct', speciesId: record.value, sinceMoment: since.value });
  }
  return succeeded(edits);
}

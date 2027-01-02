import { failed, succeeded, type Result } from '../../../../../core/result';
import type { AnswerFault } from '../../../../../universe/address/faces';
import { read } from '../../../../../universe/time/clock';
import { elapsedGyr } from '../../../../../universe/time/now';
import type { WorldChange } from './setting';

interface Recorded { readonly field: string; readonly since: string; readonly value?: number | string | boolean }

export function worldChanges({ records }: { readonly records: readonly Recorded[] }, ageTodayGyr: number): Result<readonly WorldChange[], AnswerFault> {
  const out: WorldChange[] = [];
  for (const record of records) {
    if (!record.field.startsWith('@lineage.')) continue;
    const key = record.field.slice('@lineage.'.length), since = read(record.since), value = record.value;
    const refused = (says: string): Result<never, AnswerFault> => failed({ kind: 'outside-law', law: record.field, says } as const);
    if (!since.ok) return refused(since.error.message);
    const sinceGyr = ageTodayGyr + elapsedGyr(since.value);
    if (key === 'extinct' && typeof value === 'string') out.push({ kind: 'extinct', lineage: value, sinceGyr });
    else if (typeof value !== 'number') return refused('Give a number');
    else if (key === 'light' && value > 0) out.push({ kind: 'light', factor: value, sinceGyr });
    else if (key === 'water') out.push({ kind: 'water', seaShare: value, sinceGyr });
    else if (key === 'greenhouse') out.push({ kind: 'air', greenhouseK: value, sinceGyr });
    else return refused('Give starlight above nothing');
  }
  return succeeded(out);
}

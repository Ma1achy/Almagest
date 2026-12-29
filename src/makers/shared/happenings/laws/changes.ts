import { read } from '../../../../universe/time/clock';
import type { PeoplesHappenings } from '../calendar';
import { overlaps, type Happening, type Span } from '../record';

export const PREVENT_FIELD = '@world-events.prevent';

export interface ChangeEntry {
  readonly op: 'set' | 'add' | 'remove';
  readonly field: string;
  readonly value?: number | string | boolean;
  readonly since: string;
  readonly order: number;
}

export function changesAsHappenings(address: string, records: readonly ChangeEntry[]): PeoplesHappenings {
  const preventedIds = new Set<string>();
  const madeList: Happening[] = [];

  for (const record of [...records].sort((a, b) => a.order - b.order)) {
    if (record.field === PREVENT_FIELD && typeof record.value === 'string') {
      preventedIds.add(record.value);
      continue;
    }
    if (record.op === 'remove' && record.field) {
      preventedIds.add(record.field);
    }
    const parsed = read(record.since);
    if (!parsed.ok) continue;
    const at = parsed.value;
    const label = record.op === 'set'
      ? `Saved change: ${record.field}`
      : record.op === 'add'
        ? `Added ${record.field || 'object'}`
        : `Removed ${record.field || 'object'}`;
    const why = record.op === 'set'
      ? `a saved change set ${record.field} to ${String(record.value)}`
      : record.op === 'add'
        ? 'a saved change added this object'
        : 'a saved change removed this object';
    madeList.push({
      id: `${address}/change/${record.order}/${record.field}`,
      kind: 'change',
      label,
      start: at,
      peak: at,
      end: at,
      strength: 1,
      unit: 'edit',
      why,
    });
  }

  return {
    prevented: id => preventedIds.has(id),
    made: (span: Span) => madeList.filter(h => overlaps(h, span)),
  };
}

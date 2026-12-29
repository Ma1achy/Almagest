import { failed, succeeded, unhandled, type Result } from '../../core/result';
import type { ChangeRecord } from '../../names/change/record';
import type { AnswerFault, Face, PlaceAsked, Take } from '../../universe/address/faces';
import type { Dated } from '../../universe/ages/face';
import type { History } from '../../universe/ages/gives';
import { historyOf, historyOfAge } from '../../universe/ages/history';
import { read } from '../../universe/time/clock';

export function historyFace(take: Take): Face<History> {
  return {
    async of(asked: PlaceAsked): Promise<Result<History, AnswerFault>> {
      const ages = await take('ages');
      if (!ages.ok) return ages;
      const answer = await ages.value.of(asked);
      if (!answer.ok) return answer;
      const natural = historyOfAge(answer.value);
      const changes = await take('changes');
      if (!changes.ok) {
        if (changes.error.kind !== 'not-in-yet') return changes;
        return succeeded(historyOf(natural.dates, [...natural.missing ?? [], { kind: 'part-not-in-yet', what: 'saved edits at this place' }]));
      }
      const changed = await changes.value.of(asked);
      if (!changed.ok) return changed;
      const edits: Dated[] = [];
      for (const record of [...changed.value.records].sort((a, b) => a.order - b.order)) {
        const moment = read(record.since);
        if (!moment.ok) return failed({ kind: 'outside-law', law: 'saved edit date', says: moment.error.message });
        edits.push({ moment: moment.value, ...editWords(record) });
      }
      return succeeded(historyOf([...natural.dates, ...edits], natural.missing));
    },
  };
}

function editWords({ op, field, value }: ChangeRecord): Omit<Dated, 'moment'> {
  switch (op) {
    case 'set': return { what: 'Setting changed', why: `A saved change set ${field} to ${String(value)}` };
    case 'add': return { what: 'Added', why: 'A saved change added this object' };
    case 'remove': return { what: 'Removed', why: 'A saved change removed this object' };
    default: return unhandled(op);
  }
}

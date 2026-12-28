// source: cloud/settlements d2f53bc62 settlements/people.ts
import { broken } from '../../../../../core/result';
import type { People } from '../../../../life/alien/town-plans/people.ts';
import records from '../records.json';

function readPeopleRecord(raw: unknown, id: string): People {
  if (!raw || typeof raw !== 'object' || !('id' in raw) || !('body' in raw)) {
    broken(`Missing or malformed people record: ${id}`);
  }
  return structuredClone(raw as People);
}

const rawRecords: Record<string, unknown> = records;
export const people = (id: string): People => readPeopleRecord(rawRecords[id], id);

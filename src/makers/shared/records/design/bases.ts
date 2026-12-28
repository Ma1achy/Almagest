import { broken, failed, succeeded, type Result } from '../../../../core/result';
import type { RecordFault } from '../faults';
import type { Family } from '../family';
import { RECIPE_VERSION, type DesignRecord, type Original, type Recipe, type RecordKind } from '../form';

export interface Bases {
  readonly originals: readonly DesignRecord[];
  original(id: string): Result<DesignRecord, RecordFault>;
  familyOf(record: DesignRecord): Family;
  ofKind(kind: RecordKind): readonly DesignRecord[];
}

export const untouched = (base: string): Recipe => ({ v: RECIPE_VERSION, base, lent: [], numbers: {}, choices: {} });
const recordOf = (family: Family, made: Original): DesignRecord =>
  ({ ...made, ...family.handles(made.body), kind: family.kind, family: family.name, recipe: untouched(made.id), mended: [] });

export function basesOf(families: readonly Family[]): Bases {
  const byName = new Map(families.map(f => [f.name, f])), byId = new Map<string, DesignRecord>();
  for (const family of families) for (const made of family.originals()) {
    if (byId.has(made.id)) broken(`two designs are called ${made.id}`);
    byId.set(made.id, recordOf(family, made));
  }
  const originals = [...byId.values()];
  return {
    originals,
    original(id) { const found = byId.get(id); return found ? succeeded(found) : failed({ kind: 'unknown-design', id }); },
    familyOf: record => byName.get(record.family) ?? broken(`no family is called ${record.family}`),
    ofKind: kind => originals.filter(r => r.kind === kind),
  };
}

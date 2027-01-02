import { broken, failed, succeeded, type Result } from '../../core/result';
import { addressScope, type ChangeAddress } from '../../names/change/address';
import { changesFace } from '../../names/change/face';
import type { Changes as ChangesAnswer } from '../../names/change/gives';
import { LONGEST_FIELD, registeredField, soundChange, type ChangeRecord, type ChangeValue } from '../../names/change/record';
import type { UniverseChanges } from '../../names/change/updates';
import type { AnswerFault, Face } from '../../universe/address/faces';
import type { Change, Plug } from '../plug/contract';
import { validateSavingField } from './schema';

type Declarations = readonly Pick<Plug, 'id' | 'changes'>[];

async function fieldsOf(plugs: Declarations): Promise<ReadonlyMap<string, Change>> {
  const fields = new Map<string, Change>();
  const tables = await Promise.all(plugs.map(async ({ id, changes }) => [id, typeof changes === 'function' ? await changes() : changes ?? {}] as const));
  for (const [id, table] of tables) for (const [name, field] of Object.entries(table)) {
    const key = `@${id}.${name}`, { range } = field;
    if (!registeredField(key) || key.length > LONGEST_FIELD) broken(`Use a valid change key for ${key}`);
    if (fields.has(key)) broken(`Register ${key} once`);
    if (range && (!range.every(Number.isFinite) || range[0] > range[1])) broken(`Give ${key} an ordered, finite range`);
    fields.set(key, field);
  }
  return fields;
}

function allowed(fields: ReadonlyMap<string, Change>, record: ChangeRecord): Result<void, AnswerFault> {
  const { address, field: key, value } = record;
  if (key.startsWith('@saving.')) return validateSavingField(record);
  const field = fields.get(key);
  if (!field) return failed({ kind: 'part-not-in-yet', what: `change field ${key}` });
  if (!soundChange(record)) return failed({ kind: 'outside-law', law: key, says: 'Give a valid place and value' });
  if (addressScope(address) !== field.of) return failed({ kind: 'outside-law', law: key, says: `Choose a place of this kind: ${field.of}` });
  const range = field.range;
  if (range && (typeof value !== 'number' || value < range[0] || value > range[1])) {
    return failed({ kind: 'outside-law', law: key, says: `Use ${range[0]} to ${range[1]} ${field.unit}`.trimEnd() });
  }
  return succeeded(undefined);
}

export function validatedChangesFace(store: UniverseChanges, fields: () => Promise<ReadonlyMap<string, Change>>): Required<Face<ChangesAnswer>> {
  const face = changesFace(store);
  return {
    moved: face.moved,
    async of(asked) {
      const answer = await face.of(asked);
      if (!answer.ok) return answer;
      const named = answer.value.records.filter(record => registeredField(record.field));
      // source: MEASURED 2 January 2027, the fields of every part of the universe are .3 to .4 s of code to a hand, and most worlds were never changed
      if (!named.length) return answer;
      const declared = await fields();
      for (const record of named) {
        const sound = allowed(declared, record);
        if (!sound.ok) return sound;
      }
      return answer;
    },
  };
}

export function savingFace(store: UniverseChanges, plugs: Declarations): Required<Face<ChangesAnswer>> {
  let known: ReturnType<typeof fieldsOf> | undefined;
  return validatedChangesFace(store, () => known ??= fieldsOf(plugs));
}

export function savingFor(store: UniverseChanges, plugs: readonly Plug[]) {
  const saving = plugs.find(plug => plug.id === 'saving');
  if (!saving) broken('Include the saving plug when opening saved changes');
  let known: ReturnType<typeof fieldsOf> | undefined;
  const fields = () => known ??= fieldsOf(plugs);
  const face = validatedChangesFace(store, fields);
  const plug: Plug = { ...saving, gives: { changes: { open: async () => face } } };
  async function change(address: ChangeAddress, key: string, value: ChangeValue): Promise<Result<void, AnswerFault>> {
    const declared = await fields();
    const sound = allowed(declared, { address, field: key, op: 'set', value, since: String(store.clock()), order: 0 });
    if (!sound.ok) return sound;
    store.set(address, key, value, declared.get(key)?.usual);
    return succeeded(undefined);
  }
  return { plug, fields, change };
}

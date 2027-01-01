import { failed, succeeded, type Result } from '../../core/result';
import { RECIPE_VERSION, type Loan, type Recipe, type Tint } from '../../makers/shared/records/form';
import { addressKey, compactAddress, soundAddress, type ChangeAddress } from '../../names/change/address';
import { LONGEST_WORDS, type ChangeRecord, type ChangeValue } from '../../names/change/record';
import type { UniverseChanges } from '../../names/change/updates';
import type { Answer, AnswerFault, Take } from '../../universe/address/faces';
import type { Moment } from '../../universe/time/clock';
import {
  isValidItemId, MAX_SAVED_NAME, parseChoiceEntry, parseLoanEntry, parseNumberEntry, parseSavingField, validateSavingField,
} from './schema';

export interface SavedDesign {
  readonly id: string;
  readonly name: string;
  readonly address: ChangeAddress;
  readonly recipe: Recipe;
}

export type NewSavedDesign = Omit<SavedDesign, 'id'> & { readonly id?: string };

const designKey = (id: string, part: string) => `@saving.design.${id}.${part}`;

export function encodeDesign(design: SavedDesign): Result<Readonly<Record<string, ChangeValue>>, AnswerFault> {
  const { id, name, address, recipe } = design;
  if (!isValidItemId(id)) return failed({ kind: 'outside-law', law: '@saving.design', says: 'Give a design id of 1 to 16 letters, digits, hyphens or underscores' });
  const trimmed = name.trim().slice(0, MAX_SAVED_NAME);
  if (!trimmed) return failed({ kind: 'outside-law', law: '@saving.design', says: 'A saved variant needs a name of its own' });
  if (!soundAddress(address)) return failed({ kind: 'outside-law', law: '@saving.design', says: 'Give a valid place address for the saved design' });
  if (recipe.v !== RECIPE_VERSION) return failed({ kind: 'outside-law', law: '@saving.design', says: `Use design recipe version ${RECIPE_VERSION}` });
  if (!recipe.base.trim()) return failed({ kind: 'outside-law', law: '@saving.design', says: 'Give the base design identifier' });
  const entries: Record<string, ChangeValue> = {
    [designKey(id, 'v')]: recipe.v,
    [designKey(id, 'base')]: recipe.base,
    [designKey(id, 'name')]: trimmed,
  };
  if (recipe.blended) {
    if (!recipe.blended.with.trim() || !(recipe.blended.share >= 0 && recipe.blended.share <= 1 && Number.isFinite(recipe.blended.share))) {
      return failed({ kind: 'outside-law', law: '@saving.design', says: 'Give a blended design id and a share from 0 to 1' });
    }
    entries[designKey(id, 'blendWith')] = recipe.blended.with;
    entries[designKey(id, 'blendShare')] = recipe.blended.share;
  }
  for (let k = 0; k < recipe.lent.length; k++) {
    const loan = recipe.lent[k]!;
    const text = JSON.stringify([loan.slot, loan.from, loan.fromSlot]);
    if (text.length > LONGEST_WORDS) return failed({ kind: 'outside-law', law: '@saving.design', says: `Loan ${loan.slot} exceeds ${LONGEST_WORDS} characters` });
    entries[designKey(id, `loan.${k}`)] = text;
  }
  const numbers = Object.entries(recipe.numbers).sort(([a], [b]) => a < b ? -1 : 1);
  for (let k = 0; k < numbers.length; k++) {
    const [handle, value] = numbers[k]!;
    const text = JSON.stringify([handle, value]);
    if (text.length > LONGEST_WORDS) return failed({ kind: 'outside-law', law: '@saving.design', says: `Handle ${handle} exceeds ${LONGEST_WORDS} characters` });
    entries[designKey(id, `num.${k}`)] = text;
  }
  const choices = Object.entries(recipe.choices).sort(([a], [b]) => a < b ? -1 : 1);
  for (let k = 0; k < choices.length; k++) {
    const [handle, option] = choices[k]!;
    const text = JSON.stringify([handle, option]);
    if (text.length > LONGEST_WORDS) return failed({ kind: 'outside-law', law: '@saving.design', says: `Choice ${handle} exceeds ${LONGEST_WORDS} characters` });
    entries[designKey(id, `choice.${k}`)] = text;
  }
  return succeeded(entries);
}

export function saveDesign(store: UniverseChanges, input: NewSavedDesign): Result<SavedDesign, AnswerFault> {
  const id = input.id ?? `d${store.allocateThingId().slice(1)}`;
  const design: SavedDesign = {
    id,
    name: input.name.trim().slice(0, MAX_SAVED_NAME),
    address: compactAddress(input.address),
    recipe: structuredClone(input.recipe),
  };
  const encoded = encodeDesign(design);
  if (!encoded.ok) return encoded;
  const now = String(store.clock());
  for (const [field, value] of Object.entries(encoded.value)) {
    const valid = validateSavingField({ op: 'set', address: design.address, field, value, since: now, order: 0 });
    if (!valid.ok) return valid;
  }
  const prefix = `@saving.design.${id}.`;
  const existing = store.atAddress(addressKey(design.address)).records.filter(record => record.field.startsWith(prefix));
  store.transaction(() => {
    for (const old of existing) if (!Object.hasOwn(encoded.value, old.field)) store.unset(design.address, old.field);
    for (const [field, value] of Object.entries(encoded.value)) store.set(design.address, field, value);
  });
  return succeeded(design);
}

export function removeDesign(store: UniverseChanges, address: ChangeAddress, id: string): boolean {
  const prefix = `@saving.design.${id}.`;
  const matching = store.atAddress(addressKey(address)).records.filter(record => record.field.startsWith(prefix));
  if (!matching.length) return false;
  store.transaction(() => {
    for (const record of matching) store.unset(address, record.field);
  });
  return true;
}

interface GroupedDesign {
  readonly id: string;
  readonly address: ChangeAddress;
  readonly parts: Record<string, ChangeValue>;
  readonly loans: Map<number, ChangeValue>;
  readonly numbers: Map<number, ChangeValue>;
  readonly choices: Map<number, ChangeValue>;
  maxSince: Moment;
}

export function designsFromRecords(records: readonly ChangeRecord[], moment?: Moment): Result<readonly SavedDesign[], AnswerFault> {
  const grouped = new Map<string, GroupedDesign>();
  for (const record of records) {
    if (record.op !== 'set' || !record.field.startsWith('@saving.design.')) continue;
    const valid = validateSavingField(record);
    if (!valid.ok) return valid;
    const parsed = parseSavingField(record.field);
    if (!parsed || parsed.kind !== 'design' || !parsed.id) continue;
    const slot = `${addressKey(record.address)}\x1f${parsed.id}`;
    const since = BigInt(record.since);
    let group = grouped.get(slot);
    if (!group) {
      group = { id: parsed.id, address: compactAddress(record.address), parts: {}, loans: new Map(), numbers: new Map(), choices: new Map(), maxSince: since };
      grouped.set(slot, group);
    }
    if (since > group.maxSince) group.maxSince = since;
    if (parsed.index === undefined) group.parts[parsed.part] = record.value!;
    else if (parsed.part === 'loan') group.loans.set(parsed.index, record.value!);
    else if (parsed.part === 'num') group.numbers.set(parsed.index, record.value!);
    else if (parsed.part === 'choice') group.choices.set(parsed.index, record.value!);
  }
  const out: SavedDesign[] = [];
  for (const [, { id, address, parts, loans, numbers, choices, maxSince }] of [...grouped].sort(([a], [b]) => a < b ? -1 : 1)) {
    if (moment !== undefined && maxSince > moment) continue;
    const version = parts.v, base = parts.base, name = parts.name;
    if (version !== RECIPE_VERSION || typeof base !== 'string' || typeof name !== 'string') {
      return failed({ kind: 'outside-law', law: `@saving.design.${id}`, says: 'Saved design is missing version, base or name' });
    }
    const blendWith = parts.blendWith, blendShare = parts.blendShare;
    if ((blendWith !== undefined) !== (blendShare !== undefined)) {
      return failed({ kind: 'outside-law', law: `@saving.design.${id}`, says: 'Saved blend requires both blendWith and blendShare' });
    }
    const lent: Loan[] = [];
    for (const [, raw] of [...loans].sort(([a], [b]) => a - b)) {
      const parsed = parseLoanEntry(raw);
      if (!parsed.ok) return parsed;
      lent.push(parsed.value);
    }
    const numMap: Record<string, number | Tint> = {};
    for (const [, raw] of [...numbers].sort(([a], [b]) => a - b)) {
      const parsed = parseNumberEntry(raw);
      if (!parsed.ok) return parsed;
      numMap[parsed.value[0]] = parsed.value[1];
    }
    const choiceMap: Record<string, string> = {};
    for (const [, raw] of [...choices].sort(([a], [b]) => a - b)) {
      const parsed = parseChoiceEntry(raw);
      if (!parsed.ok) return parsed;
      choiceMap[parsed.value[0]] = parsed.value[1];
    }
    const recipe: Recipe = {
      v: RECIPE_VERSION,
      base,
      ...(typeof blendWith === 'string' && typeof blendShare === 'number' ? { blended: { with: blendWith, share: blendShare } } : {}),
      lent,
      numbers: numMap,
      choices: choiceMap,
    };
    out.push({ id, name, address, recipe });
  }
  return succeeded(out);
}

export function designsInStore(store: UniverseChanges, address?: string, moment?: Moment): Result<readonly SavedDesign[], AnswerFault> {
  const records = address !== undefined ? store.atAddress(address).records : store.visible().changes;
  return designsFromRecords(records, moment);
}

export async function designsInFace(take: Take, address: string, moment: Moment): Promise<Answer<readonly SavedDesign[]>> {
  const changes = await take('changes');
  if (!changes.ok) return changes;
  const answer = await changes.value.of({ address, moment });
  if (!answer.ok) return answer;
  return designsFromRecords(answer.value.records, moment);
}

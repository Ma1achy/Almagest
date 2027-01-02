import { failed, succeeded, type Result } from '../../core/result';
import { addressKey, addressScope, type ChangeAddress, type ChangeScope } from '../../names/change/address';
import { cloneItem, slotOf } from '../../names/change/index';
import type { KeyedChange, Step } from '../../names/change/log';
import { isTile, type ChangeItem, type ChangeRecord } from '../../names/change/record';
import type { UniverseChanges } from '../../names/change/updates';
import type { GroundTileDiff } from '../../names/place/ground-tile';
import { describe, type Refused } from '../../names/saving/check';
import { openSave, type OpenSaveResult, type SaveResolvers, type UniverseSave } from '../../names/saving/write';
import type { AnswerFault } from '../../universe/address/faces';
import { designsFromRecords } from './designs';
import { routesFromRecords } from './routes';
import { parseSavingField, savingGroupKey, validateSavingField, type SavingKind } from './schema';
import { sightFromRecords } from './sight';

export interface GroupedChangeItem {
  readonly key: string;
  readonly scope: ChangeScope;
  readonly address: ChangeAddress;
  readonly kind: SavingKind | 'tile' | 'record';
  readonly groupId?: string;
  readonly records: readonly ChangeRecord[];
  readonly tile?: GroundTileDiff;
  readonly since: string;
  readonly order: number;
}

function groupKeyOf(item: ChangeItem): string {
  if (isTile(item)) return slotOf(item);
  return savingGroupKey(addressKey(item.address), item.field) ?? slotOf(item);
}

function faultReason(fault: AnswerFault): string {
  if (fault.kind === 'outside-law') return fault.says;
  if (fault.kind === 'part-not-in-yet') return `not in yet: ${fault.what}`;
  return fault.kind;
}

export function filterSavingChanges(changes: readonly ChangeRecord[]): { readonly valid: ChangeRecord[]; readonly refused: Refused[] } {
  const valid: ChangeRecord[] = [];
  const refused: Refused[] = [];
  const groups = new Map<string, { kind: SavingKind; records: ChangeRecord[] }>();
  for (const record of changes) {
    if (!record.field.startsWith('@saving.')) {
      valid.push(record);
      continue;
    }
    const checked = validateSavingField(record);
    if (!checked.ok) {
      refused.push({ what: describe(record), why: faultReason(checked.error) });
      continue;
    }
    const parsed = parseSavingField(record.field)!;
    const key = savingGroupKey(addressKey(record.address), record.field)!;
    let group = groups.get(key);
    if (!group) groups.set(key, group = { kind: parsed.kind, records: [] });
    group.records.push(record);
  }
  for (const [, { kind, records }] of groups) {
    const checked = kind === 'sight'
      ? sightFromRecords(records)
      : kind === 'route'
        ? routesFromRecords(records)
        : designsFromRecords(records);
    if (checked.ok) valid.push(...records);
    else for (const record of records) refused.push({ what: describe(record), why: faultReason(checked.error) });
  }
  return { valid, refused };
}

export function stepsFromItems(items: readonly ChangeItem[]): Step[] {
  const groups = new Map<string, { order: number; ops: KeyedChange[] }>();
  for (const item of items) {
    const groupKey = groupKeyOf(item);
    const order = item.order ?? 0;
    const op: KeyedChange = { key: slotOf(item), after: cloneItem(item) };
    let group = groups.get(groupKey);
    if (!group) groups.set(groupKey, group = { order, ops: [] });
    if (order > group.order) group.order = order;
    group.ops.push(op);
  }
  return [...groups]
    .sort(([ka, a], [kb, b]) => a.order - b.order || (ka < kb ? -1 : ka > kb ? 1 : 0))
    .map(([, group], index) => ({ id: `0.${index + 1}`, ops: group.ops }));
}

export function hydrateWithHistory(store: UniverseChanges, items: readonly ChangeItem[], world = store.world): void {
  store.hydrate({ v: 1, world, items: [...items], undo: stepsFromItems(items), redo: [] }, []);
}

export function openSavedChanges(
  input: UniverseSave | string | Uint8Array,
  resolvers?: SaveResolvers,
): Result<OpenSaveResult, { readonly kind: 'damaged file' }> {
  const opened = openSave(input, resolvers);
  if (!opened) return failed({ kind: 'damaged file' });
  const { valid, refused } = filterSavingChanges(opened.save.changes);
  const items: ChangeItem[] = [...valid, ...opened.save.tiles];
  hydrateWithHistory(opened.changes, items, opened.changes.world);
  if (opened.unplaced.length) opened.changes.recordUnplaced(opened.unplaced);
  return succeeded({
    ...opened,
    save: { ...opened.save, changes: valid },
    refused: [...opened.refused, ...refused],
  });
}

export function revertSavingKey(store: UniverseChanges, key: string): boolean {
  const entries = store.entries();
  const groupMatches = entries.filter(entry => {
    if (!entry.record) return false;
    const groupKey = savingGroupKey(addressKey(entry.record.address), entry.record.field);
    return groupKey === key;
  });
  if (groupMatches.length) {
    store.transaction(() => {
      for (const entry of groupMatches) store.unset(entry.record!.address, entry.record!.field);
    });
    return true;
  }
  const exact = entries.find(entry => entry.key === key);
  if (!exact) return false;
  if (exact.record) {
    const groupKey = savingGroupKey(addressKey(exact.record.address), exact.record.field);
    if (groupKey) return revertSavingKey(store, groupKey);
  }
  return store.revert(key);
}

export function groupedChangeEntries(store: UniverseChanges): readonly GroupedChangeItem[] {
  const byGroup = new Map<string, {
    key: string;
    scope: ChangeScope;
    address: ChangeAddress;
    kind: GroupedChangeItem['kind'];
    groupId?: string;
    records: ChangeRecord[];
    tile?: GroundTileDiff;
    since: string;
    order: number;
  }>();
  for (const entry of store.entries()) {
    if (entry.tile) {
      byGroup.set(entry.key, {
        key: entry.key,
        scope: 'ground',
        address: entry.tile.address,
        kind: 'tile',
        records: [],
        tile: entry.tile,
        since: entry.tile.since ?? '0',
        order: entry.tile.order ?? 0,
      });
      continue;
    }
    const record = entry.record!;
    const addr = addressKey(record.address);
    const groupKey = savingGroupKey(addr, record.field);
    if (!groupKey) {
      byGroup.set(entry.key, {
        key: entry.key,
        scope: addressScope(record.address),
        address: record.address,
        kind: 'record',
        records: [record],
        since: record.since,
        order: record.order,
      });
      continue;
    }
    const parsed = parseSavingField(record.field)!;
    let group = byGroup.get(groupKey);
    if (!group) {
      group = {
        key: groupKey,
        scope: addressScope(record.address),
        address: record.address,
        kind: parsed.kind,
        ...(parsed.id ? { groupId: parsed.id } : {}),
        records: [],
        since: record.since,
        order: record.order,
      };
      byGroup.set(groupKey, group);
    }
    group.records.push(record);
    if (record.order > group.order) { group.order = record.order; group.since = record.since; }
  }
  return [...byGroup.values()].sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
}

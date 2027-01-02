import { failed, succeeded, type Result } from '../../core/result';
import { noteFault } from '../../core/workers/spawn';
import type { ChangeShelf } from '../../names/change/shelf';
import type { Snapshot } from '../../names/change/log';
import { WORLD } from '../../names/place/description/text';
import { saysOfSave, type SaveFault } from '../../names/saving/fault';
import { saveToJson } from '../../names/saving/write';
import { commonIn } from '../../universe/common';
import { filterSavingChanges, stepsFromItems } from '../../session/saving/history';
import { saveOfMade, type Made, type ReadFile, type Universes } from '../universe/list';

export interface SaveDoors { readonly shelf: Universes; changeShelf(): Promise<ChangeShelf> }

const storeOf = (changes: ChangeShelf, m: Made) => changes.of(m.seed, commonIn(m), m.id);

async function written(changes: ChangeShelf, m: Made) {
  const store = storeOf(changes, m), done = await changes.settled(store);
  return done.ok ? succeeded(store) : done;
}

async function rollbackRemove(changes: ChangeShelf, id: number): Promise<void> {
  const undone = await changes.remove(id);
  if (!undone.ok) noteFault('Could not clean up partial save changes', saysOfSave(undone.error));
}

export function newSave({ shelf }: SaveDoors, m: Omit<Made, 'id'>, id?: number): Result<Made, SaveFault> {
  return shelf.add({ world: WORLD, ...m }, id);
}

export async function copySave(doors: SaveDoors, of: Made, name: string, id = doors.shelf.newId()): Promise<Result<Made, SaveFault>> {
  const { shelf } = doors;
  if (shelf.full) return failed({ kind: 'too many saves' });
  const { changes: _changes, tiles: _tiles, ...rest } = of, made: Made = { ...structuredClone(rest), id, name: name.trim().slice(0, 40) };
  void _changes; void _tiles;
  const changes = await doors.changeShelf();
  const from = await written(changes, of);
  if (!from.ok) return from;
  const snapshot: Snapshot = structuredClone(from.value.snapshot());
  const planted = await changes.plant(storeOf(changes, made), async (): Promise<Result<Snapshot, SaveFault>> => succeeded(snapshot));
  if (!planted.ok) {
    await rollbackRemove(changes, id);
    return planted;
  }
  const listed = shelf.put(made);
  if (!listed.ok) {
    await rollbackRemove(changes, id);
    return listed;
  }
  return succeeded(made);
}

export function renameSave(shelf: Universes, id: number, name: string): Result<Made, SaveFault> {
  const made = shelf.list.find(m => m.id === id), to = name.trim().slice(0, 40);
  if (!made || !to) return failed({ kind: 'no such save' });
  made.name = to;
  const done = shelf.write();
  return done.ok ? succeeded(made) : done;
}

export async function deleteSave(doors: SaveDoors, id: number): Promise<Result<void, SaveFault>> {
  const made = doors.shelf.list.find(m => m.id === id);
  if (!made) return failed({ kind: 'no such save' });
  const changes = await doors.changeShelf();
  const from = await written(changes, made);
  if (!from.ok && from.error.kind !== 'storage full') return from;
  const backup: Snapshot = structuredClone((from.ok ? from.value : storeOf(changes, made)).snapshot());
  const removed = await changes.remove(id);
  if (!removed.ok) return removed;
  const dropped = doors.shelf.drop(id);
  if (dropped.ok) return dropped;
  const restored = await changes.plant(storeOf(changes, made), async (): Promise<Result<Snapshot, SaveFault>> => succeeded(backup));
  if (!restored.ok) noteFault('Could not restore changes after save deletion failed', saysOfSave(restored.error));
  return dropped;
}

export async function fileOfSave(doors: SaveDoors, m: Made): Promise<Result<string, SaveFault>> {
  const store = await written(await doors.changeShelf(), m);
  return store.ok ? succeeded(saveToJson(saveOfMade(m, store.value))) : store;
}

export async function takeSave(doors: SaveDoors, read: ReadFile, id = doors.shelf.newId()): Promise<Result<Made, SaveFault>> {
  const { shelf } = doors;
  if (shelf.full) return failed({ kind: 'too many saves' });
  const { id: _id, changes: list = [], tiles = [], ...rest } = read.made, made: Made = { ...rest, id };
  void _id;
  const changes = await doors.changeShelf(), store = storeOf(changes, made);
  const { valid } = filterSavingChanges(list);
  const items = [...valid, ...tiles];
  const planted = await changes.plant(store, async () => succeeded({ v: 1 as const, world: made.world ?? store.world, items, undo: stepsFromItems(items), redo: [] }));
  if (!planted.ok) {
    await rollbackRemove(changes, id);
    return planted;
  }
  const listed = shelf.put(made);
  if (!listed.ok) {
    await rollbackRemove(changes, id);
    return listed;
  }
  return succeeded(made);
}

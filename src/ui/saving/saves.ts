import { failed, succeeded, type Result } from '../../core/result';
import type { ChangeShelf } from '../../names/change/shelf';
import type { Snapshot } from '../../names/change/log';
import type { SaveFault } from '../../names/saving/fault';
import { commonIn } from '../../universe/common';
import { filterSavingChanges, stepsFromItems } from '../../session/saving/history';
import { toFile, type Made, type ReadFile, type Universes } from '../universe/list';

export interface SaveDoors { readonly shelf: Universes; changeShelf(): Promise<ChangeShelf> }

const storeOf = (changes: ChangeShelf, m: Made) => changes.of(m.seed, commonIn(m), m.id);

async function written(changes: ChangeShelf, m: Made) {
  const store = storeOf(changes, m), done = await changes.settled(store);
  return done.ok ? succeeded(store) : done;
}

export function newSave({ shelf }: SaveDoors, m: Omit<Made, 'id'>, id?: number): Result<Made, SaveFault> {
  return shelf.add(m, id);
}

export async function copySave(doors: SaveDoors, of: Made, name: string, id = doors.shelf.newId()): Promise<Result<Made, SaveFault>> {
  const { shelf } = doors;
  if (shelf.full) return failed({ kind: 'too many saves' });
  const { changes: _changes, tiles: _tiles, ...rest } = of, made: Made = { ...structuredClone(rest), id, name: name.trim().slice(0, 40) };
  void _changes; void _tiles;
  const listed = shelf.put(made);
  if (!listed.ok) return listed;
  const changes = await doors.changeShelf();
  const planted = await changes.plant(storeOf(changes, made), async (): Promise<Result<Snapshot, SaveFault>> => {
    const from = await written(changes, of);
    return from.ok ? succeeded(structuredClone(from.value.snapshot())) : from;
  });
  if (!planted.ok) return planted;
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
  if (!doors.shelf.list.some(m => m.id === id)) return failed({ kind: 'no such save' });
  const done = doors.shelf.drop(id);
  if (!done.ok) return done;
  return (await doors.changeShelf()).remove(id);
}

export async function fileOfSave(doors: SaveDoors, m: Made): Promise<Result<string, SaveFault>> {
  const store = await written(await doors.changeShelf(), m);
  return store.ok ? succeeded(toFile({ ...m, ...store.value.folded() })) : store;
}

export async function takeSave(doors: SaveDoors, read: ReadFile, id = doors.shelf.newId()): Promise<Result<Made, SaveFault>> {
  const { shelf } = doors;
  if (shelf.full) return failed({ kind: 'too many saves' });
  const { id: _id, changes: list = [], tiles = [], ...rest } = read.made, made: Made = { ...rest, id };
  void _id;
  const listed = shelf.put(made);
  if (!listed.ok) return listed;
  const changes = await doors.changeShelf(), store = storeOf(changes, made);
  const { valid } = filterSavingChanges(list);
  const items = [...valid, ...tiles];
  const planted = await changes.plant(store, async () => succeeded({ v: 1 as const, world: made.world ?? store.world, items, undo: stepsFromItems(items), redo: [] }));
  if (!planted.ok) return planted;
  return succeeded(made);
}

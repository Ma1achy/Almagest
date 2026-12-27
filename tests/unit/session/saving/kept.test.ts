/** The store as it is kept: appended, folded, read again after a crash, followed by a second tab. */
import { expect, it, vi } from 'vitest';
import { keepStore, FOLD_AFTER, type ChangeDb, type Kept } from '../../../../src/names/change/keeper';
import { changeWork } from '../../names/change/work';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { ChangeShelf } from '../../../../src/names/change/shelf';
import { saysOfSave } from '../../../../src/names/saving/fault';
import { HOME } from '../../../../src/session/universe';
import type { StarAt } from '../../../../src/names/place/where';

const star = (k: number): StarAt => ({ seed: k + 1, at: [k / 1000, 0, 0], light: 1, age: 4, metals: 0 });
const name = (s: UniverseChanges, k: number, to: string) => s.set({ galaxy: HOME, star: star(k), body: 'A1' }, 'name', to);
const named = (s: UniverseChanges, k: number) => s.systemEdits(HOME, star(k))?.['A1.name'];

/** A database that keeps copies, as the browser does, and can be told to refuse. */
function memory() {
  const state = { full: false, appends: 0, lanes: 0, forms: new Map<string, unknown>(), log: new Map<string, unknown[]>() };
  const kept = (u: string): Kept => structuredClone({ snapshot: state.forms.get(u), entries: state.log.get(u) ?? [] });
  const db: ChangeDb = {
    lane: async () => ++state.lanes,
    read: async u => kept(u),
    append: async (u, e) => { if (state.full) throw new DOMException('No room left', 'QuotaExceededError'); state.appends++; state.log.set(u, [...state.log.get(u) ?? [], structuredClone(e)]); },
    compact: async (u, fold) => { const form = fold(kept(u)); if (form === undefined) return; state.forms.set(u, structuredClone(form)); state.log.delete(u); },
    remove: async u => { state.forms.delete(u); state.log.delete(u); },
  };
  return { db, state };
}
const open = async (db: ChangeDb, said: string[] = []) => {
  const store = new UniverseChanges({ seed: 1 }), keeper = keepStore(store, db, { say: w => said.push(w), moved() {} });
  await keeper.settled();
  return { store, keeper, said };
};

it('a page closed at any moment comes back with every edit that was written, and can still take steps back', async () => {
  const { db } = memory(), first = await open(db);
  name(first.store, 0, 'One'); name(first.store, 1, 'Two'); first.store.undo();
  await first.keeper.settled();
  const again = await open(db);
  expect([named(again.store, 0), named(again.store, 1)]).toEqual(['One', undefined]);
  expect(again.store.redo()).toBe(true);
  expect(named(again.store, 1)).toBe('Two');
});

it('a write that failed half way loses that edit alone, says so, and it is written with the next', async () => {
  const { db, state } = memory(), one = await open(db);
  name(one.store, 0, 'One'); await one.keeper.settled();
  state.full = true;
  name(one.store, 1, 'Two'); await one.keeper.settled();
  expect(one.said).toEqual([saysOfSave({ kind: 'storage full' })]);
  // A crash now: what had been written stands.
  const crashed = await open(db);
  expect([named(crashed.store, 0), named(crashed.store, 1)]).toEqual(['One', undefined]);
  state.full = false;
  name(one.store, 2, 'Three'); await one.keeper.settled();
  expect(one.said.at(-1)).toBe('Changes are saved again');
  const after = await open(db);
  expect([named(after.store, 1), named(after.store, 2)]).toEqual(['Two', 'Three']);
});

it('10,000 changes: the log is folded on the way, and one more edit appends one entry of the same size', async () => {
  const { db, state } = memory(), one = await open(db);
  for (let k = 0; k < 10_000; k++) name(one.store, k, 'n' + k);
  await one.keeper.settled();
  expect(state.forms.size).toBe(1);
  expect(state.log.get('1')?.length ?? 0).toBeLessThan(Math.max(FOLD_AFTER, 10_000 / 4) + 1);
  const before = state.appends;
  const read = vi.spyOn(db, 'read'), compact = vi.spyOn(db, 'compact');
  const snapshot = vi.spyOn(one.store, 'snapshot'), folded = vi.spyOn(one.store, 'folded');
  const indexes = changeWork(one.store);
  name(one.store, 10_000, 'one more');
  await one.keeper.settled();
  expect(state.appends - before).toBe(1);
  expect(JSON.stringify(state.log.get('1')!.at(-1)).length).toBeLessThan(600);
  expect(indexes.map(index => index.writes)).toEqual([1, 0]);
  for (const index of indexes) expect(index.scans).toBe(0);
  for (const operation of [read, compact, snapshot, folded]) expect(operation).not.toHaveBeenCalled();
  const again = await open(db);
  expect(again.store.size).toBe(10_001);
});

it('two tabs both write; each follows the other, and their added bodies have numbers of their own', async () => {
  const { db } = memory(), a = await open(db), b = await open(db);
  const ida = a.store.allocateBodyId('A', 'planet'), idb = b.store.allocateBodyId('A', 'planet');
  expect(ida).not.toBe(idb);
  name(a.store, 0, 'from a'); await a.keeper.settled();
  name(b.store, 1, 'from b'); await b.keeper.settled();
  await a.keeper.follow(); await b.keeper.follow();
  for (const s of [a.store, b.store]) expect([named(s, 0), named(s, 1)]).toEqual(['from a', 'from b']);
  // A step back takes one's own, not the other's.
  expect(a.store.undo()).toBe(true);
  await a.keeper.settled(); await b.keeper.follow();
  for (const s of [a.store, b.store]) expect([named(s, 0), named(s, 1)]).toEqual([undefined, 'from b']);
});

it('what cannot be read is said, and is not folded away', async () => {
  const { db, state } = memory(), one = await open(db);
  name(one.store, 0, 'One'); await one.keeper.settled();
  state.log.get('1')!.push({ k: 'do', step: { id: 'x', ops: [{ key: 'k', after: { op: 'nonsense' } }] } });
  const again = await open(db);
  expect(again.said).toEqual(['1 kept change could not be read']);
  for (let k = 1; k <= FOLD_AFTER; k++) name(again.store, k, 'n');
  await again.keeper.settled();
  expect(state.log.get('1')!.some(e => JSON.stringify(e).includes('nonsense'))).toBe(true);
});

it('what is done with a store waits until what was kept of it is read; a link opened before then stays looked at, the clash for the person to choose', async () => {
  const { db } = memory(), first = await open(db);
  name(first.store, 0, 'Mine'); await first.keeper.settled();
  const shelf = new ChangeShelf();
  shelf.onOpen = s => shelf.reading(s, keepStore(s, db, { say() {}, moved() {} }).settled());
  const store = shelf.of(1), theirs = new UniverseChanges({ seed: 1 });
  name(theirs, 0, 'Theirs');
  // Opened while the read is on its way.
  store.look('Link', theirs.folded().changes);
  let seen: string | number | undefined;
  await new Promise<void>(done => shelf.whenRead(store, () => { seen = named(store, 0); done(); }));
  expect(seen).toBe('Theirs');
  expect(store.clashes()).toHaveLength(1);
  expect(store.folded().changes.map(c => c.value)).toEqual(['Mine']);
});

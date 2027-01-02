import { keepStore, type ChangeDb, type Keeper, type Kept } from '../../names/change/keeper';
import type { ChangeShelf } from '../../names/change/shelf';
import { attemptAsync, failed } from '../../core/result';
import { heard, noteFault } from '../../core/workers/spawn';
import { saysOfSave, storageFault } from '../../names/saving/fault';

const NAME = 'almagest.changes', LOG = 'log', FOLD = 'fold', META = 'meta';
const done = (t: IDBTransaction) => new Promise<void>((yes, no) => { t.oncomplete = () => yes(); t.onabort = t.onerror = () => no(t.error ?? new Error('The browser refused')); });

export function idbChangeDb(factory: IDBFactory): ChangeDb {
  let opened: Promise<IDBDatabase> | undefined;
  const db = () => opened ??= new Promise<IDBDatabase>((yes, no) => {
    const ask = factory.open(NAME, 1);
    ask.onupgradeneeded = () => { ask.result.createObjectStore(LOG, { autoIncrement: true }).createIndex('universe', 'universe'); ask.result.createObjectStore(FOLD); ask.result.createObjectStore(META); };
    ask.onsuccess = () => yes(ask.result);
    ask.onerror = () => { opened = undefined; no(ask.error ?? new Error('The browser refused')); };
  });
  const gather = (t: IDBTransaction, universe: string, then: (kept: Kept, keys: IDBValidKey[]) => void) => {
    const form = t.objectStore(FOLD).get(universe), index = t.objectStore(LOG).index('universe'), all = index.getAll(universe), keys = index.getAllKeys(universe);
    keys.onsuccess = () => then({ snapshot: form.result as unknown, entries: (all.result as { entry: unknown }[]).map(x => x.entry) }, keys.result);
  };
  return {
    async lane() {
      const t = (await db()).transaction(META, 'readwrite'), s = t.objectStore(META), ask = s.get('lane');
      let lane = 1;
      ask.onsuccess = () => { lane = (Number(ask.result ?? 0) % 63) + 1; s.put(lane, 'lane'); };
      await done(t);
      return lane;
    },
    async read(universe) {
      const t = (await db()).transaction([LOG, FOLD], 'readonly');
      let kept: Kept = { entries: [] };
      gather(t, universe, x => { kept = x; });
      await done(t);
      return kept;
    },
    async append(universe, entry) {
      const t = (await db()).transaction(LOG, 'readwrite');
      t.objectStore(LOG).add({ universe, entry });
      await done(t);
    },
    async compact(universe, fold) {
      const t = (await db()).transaction([LOG, FOLD], 'readwrite');
      gather(t, universe, (kept, keys) => {
        const form = fold(kept);
        if (form === undefined) return;
        t.objectStore(FOLD).put(form, universe);
        for (const k of keys) t.objectStore(LOG).delete(k);
      });
      await done(t);
    },
    async remove(universe) {
      const t = (await db()).transaction([LOG, FOLD], 'readwrite');
      gather(t, universe, (_, keys) => {
        t.objectStore(FOLD).delete(universe);
        for (const k of keys) t.objectStore(LOG).delete(k);
      });
      await done(t);
    },
  };
}

export function keepChanges(shelf: ChangeShelf, say: (words: string) => void, moved: () => void,
  db: ChangeDb | undefined = typeof indexedDB === 'undefined' ? undefined : idbChangeDb(indexedDB)): void {
  if (!db) {
    const refused = () => Promise.resolve(failed({ kind: 'storage refused' } as const));
    shelf.kept = { settled: refused, plant: refused, remove: refused };
    say(saysOfSave({ kind: 'storage refused' }));
    return;
  }
  const keepers = new Map<string, Keeper>();
  const others = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel(NAME);
  if (others) others.onmessage = e => { const keeper = keepers.get(String(e.data)); if (keeper) heard(keeper.follow(), 'Changes of another window could not be read'); };
  shelf.kept = {
    settled: store => keepers.get(store.key)!.settled(),
    plant: (store, snapshot) => keepers.get(store.key)!.plant(snapshot),
    remove: async key => {
      const keeper = keepers.get(key);
      if (keeper) {
        const flushed = await keeper.settled();
        if (!flushed.ok && flushed.error.kind !== 'storage full' && flushed.error.kind !== 'storage refused' && flushed.error.kind !== 'newer format') {
          noteFault('Changes could not settle before removal', saysOfSave(flushed.error));
        }
      }
      const removed = await attemptAsync(() => db.remove(key), storageFault);
      if (removed.ok) keepers.delete(key);
      return removed;
    },
  };
  shelf.onOpen = store => {
    const keeper = keepStore(store, db, { say, moved, wrote: () => others?.postMessage(store.key) });
    keepers.set(store.key, keeper);
    shelf.reading(store, keeper.settled());
  };
}

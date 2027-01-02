import { heard } from '../../core/workers/spawn';
import type { Settings } from '../../universe/common';
import { saveKey, universeKey, UniverseChanges } from './updates';
import type { Snapshot } from './log';
import type { SaveFault } from '../saving/fault';
import { succeeded, type Result } from '../../core/result';

export interface ShelfKeeping {
  settled(store: UniverseChanges): Promise<Result<void, SaveFault>>;
  plant(store: UniverseChanges, snapshot: Snapshot): Promise<Result<void, SaveFault>>;
  remove(key: string): Promise<Result<void, SaveFault>>;
}

export class ChangeShelf {
  private readonly stores = new Map<string, UniverseChanges>();
  private opened?: (store: UniverseChanges) => void;
  private readonly unread = new Map<string, Promise<unknown>>();
  private coming?: Promise<unknown>;
  kept?: ShelfKeeping;
  clock: () => bigint = () => 0n;
  waitFor(database: Promise<unknown>): void {
    this.coming = database;
    const here = () => { if (this.coming === database) this.coming = undefined; };
    void database.then(here, here);
  }
  reading(store: UniverseChanges, read: Promise<unknown>): void {
    this.unread.set(store.key, read);
    heard(read.then(() => { if (this.unread.get(store.key) === read) this.unread.delete(store.key); }), 'Kept changes could not be read');
  }
  whenRead(store: UniverseChanges, work: () => void): void {
    const next = () => this.whenRead(store, work), wait = this.coming ?? this.unread.get(store.key);
    if (wait) void wait.then(next, next); else work();
  }
  read(store: UniverseChanges): Promise<void> { return new Promise(done => { this.whenRead(store, done); }); }
  set onOpen(f: (store: UniverseChanges) => void) { this.opened = f; for (const s of this.stores.values()) f(s); }
  of(seed: number, recipe?: Settings, save = 0): UniverseChanges {
    const key = save ? saveKey(save) : universeKey(seed, recipe);
    let store = this.stores.get(key);
    if (!store) { this.stores.set(key, store = new UniverseChanges({ seed, recipe, save })); store.clock = () => this.clock(); this.opened?.(store); }
    else if (recipe) store.setRecipe(recipe);
    return store;
  }
  async settled(store: UniverseChanges): Promise<Result<void, SaveFault>> {
    await this.read(store);
    return this.kept ? this.kept.settled(store) : succeeded(undefined);
  }
  plant(store: UniverseChanges, from: () => Promise<Result<Snapshot, SaveFault>>): Promise<Result<void, SaveFault>> {
    const before = Promise.all([this.coming, this.unread.get(store.key)]);
    const done = (async (): Promise<Result<void, SaveFault>> => {
      await before;
      const given = await from();
      if (!given.ok) return given;
      store.hydrate(given.value, []);
      return this.kept ? this.kept.plant(store, given.value) : succeeded(undefined);
    })();
    this.reading(store, done);
    return done;
  }
  async remove(save: number): Promise<Result<void, SaveFault>> {
    const key = saveKey(save);
    const done = this.kept ? await this.kept.remove(key) : succeeded(undefined);
    if (done.ok) this.stores.delete(key);
    return done;
  }
}

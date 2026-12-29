import { readEntry, readSnapshot, writeEntry, writeSnapshot, type LogEntry, type Snapshot } from './log';
import { UniverseChanges } from './updates';
import { WORLD } from '../place/description/text';
import { saysOfSave, storageFault, type SaveFault } from '../saving/fault';
import { failed, succeeded, type Result } from '../../core/result';

export interface Kept { snapshot?: unknown; entries: unknown[] }
export interface ChangeDb {
  lane(): Promise<number>;
  read(universe: string): Promise<Kept>;
  append(universe: string, entry: unknown): Promise<void>;
  compact(universe: string, fold: (kept: Kept) => unknown): Promise<void>;
  remove(universe: string): Promise<void>;
}
export interface KeeperHooks {
  say(words: string): void;
  moved(): void;
  wrote?(): void;
}
export interface Keeper {
  follow(): Promise<void>;
  settled(): Promise<Result<void, SaveFault>>;
  plant(snapshot: Snapshot): Promise<Result<void, SaveFault>>;
}

export const FOLD_AFTER = 500;

function parsed(kept: Kept): { snapshot?: Snapshot; entries: LogEntry[]; lost: number } {
  let lost = 0;
  const read = kept.snapshot === undefined ? undefined : readSnapshot(kept.snapshot);
  if (kept.snapshot !== undefined && !read) lost++;
  const entries = kept.entries.flatMap(x => { const e = readEntry(x); if (!e) lost++; return e ? [e] : []; });
  return { snapshot: read?.snapshot, entries, lost: lost + (read?.lost ?? 0) };
}
const newer = ({ snapshot }: Kept) => Number((snapshot as { v?: unknown } | undefined)?.v) > 1;
function folded(kept: Kept, seed: number, recipe: object) {
  const { snapshot, entries, lost } = parsed(kept);
  if (lost) return undefined;
  const all = new UniverseChanges({ seed, recipe });
  all.hydrate(snapshot, entries);
  return writeSnapshot(all.snapshot());
}

export function keepStore(store: UniverseChanges, db: ChangeDb, hooks: KeeperHooks): Keeper {
  const queue: LogEntry[] = [], fold = () => db.compact(store.key, kept => folded(kept, store.seed, store.recipe));
  let since = 0, fault: SaveFault | undefined, read = false, chain: Promise<void> = Promise.resolve();
  const refuse = (next: SaveFault) => {
    if (!fault) hooks.say(saysOfSave(next));
    fault = next;
  };
  const next = (work: () => Promise<void>): void => { chain = chain.then(work).catch((thrown: unknown) => { refuse(storageFault(thrown)); }); };
  const written = () => chain.then(() => fault || !read || queue.length ? failed(fault ?? { kind: 'storage refused' }) : succeeded(undefined));
  const flush = async () => {
    if (!read) return;
    while (queue.length) {
      await db.append(store.key, writeEntry(queue[0]!));
      queue.shift(); since++;
      hooks.wrote?.();
      if (fault) { fault = undefined; hooks.say('Changes are saved again'); }
    }
    if (since >= Math.max(FOLD_AFTER, store.size / 4)) { since = 0; await fold(); }
  };
  store.log = { append: e => { queue.push(structuredClone(e)); next(flush); } };
  next(async () => {
    store.lane = await db.lane();
    let kept = await db.read(store.key);
    if (kept.snapshot === undefined && !kept.entries.length) {
      await db.compact(store.key, current => {
        kept = current;
        if (current.snapshot !== undefined || current.entries.length) return undefined;
        return writeSnapshot({ v: 1, world: store.world, items: [], undo: [], redo: [] });
      });
    }
    if (newer(kept)) { refuse({ kind: 'newer format' }); return; }
    const { snapshot, entries, lost } = parsed(kept);
    since = entries.length;
    store.hydrate(snapshot, [...entries, ...queue]);
    if (snapshot && snapshot.world !== WORLD) hooks.say('These changes were made under another version of the world: some may find no place');
    if (lost) hooks.say(`${lost} kept ${lost === 1 ? 'change' : 'changes'} could not be read`);
    read = true;
    hooks.moved();
    await flush();
  });
  return {
    follow: () => { next(async () => {
      const { snapshot, entries } = parsed(await db.read(store.key));
      store.rebase(snapshot, [...entries, ...queue]);
      hooks.moved();
    }); return chain; },
    settled: () => { next(flush); return written(); },
    plant: snapshot => {
      next(async () => {
        if (!read) return;
        store.hydrate(snapshot, queue);
        await db.compact(store.key, () => writeSnapshot(snapshot));
        hooks.wrote?.();
        fault = undefined;
        hooks.moved();
      });
      return written();
    },
  };
}

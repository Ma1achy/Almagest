import type { Start } from '../../session/galaxy/start';
import { LEFT, readLeft, readView, type Left } from '../saving/left';
import { commonIn, setCommon, type Settings } from '../../universe/common';
import { cloneChange, soundChange, type ChangeRecord } from '../../names/change/updates';
import { cloneGroundTile, deserializeGroundTile, isZeroTile, serializeGroundTile, type GroundTileDiff } from '../../names/place/ground-tile';
import { buildSave, openSave, packSave, type OpenSaveResult, type SaveResolvers } from '../../names/saving/write';
import type { UniverseChanges } from '../../names/change/updates';
import { MOST_CHANGES, MOST_JSON, refusal } from '../../names/saving/check';
import { WORLD } from '../../names/place/text';
import { USUAL_UNIVERSE, isUniverse } from '../../names/universe';
import type { SavedWorldView as SavedView } from '../../session/world-face';
import { SAVE_FORMAT } from '../../names/saving/write';
import { storageFault, type SaveFault } from '../../names/saving/fault';
import { attempt, failed, succeeded, type Result } from '../../core/result';

/** With what it has beside its seed (universe/common.ts): left out for none and for ours. */
export interface Made extends Settings {
  id: number; name: string; seed: number; start: Start;
  world?: number;
  /** Where one was last in it, and when. */ last?: SavedView;
  changes?: ChangeRecord[];
  tiles?: GroundTileDiff[];
}
export const STARTING: readonly [Start, string][] = [['spiral', 'Spiral galaxy'], ['barred', 'Barred galaxy'], ['elliptical', 'Elliptical galaxy'], ['cluster', 'Cluster'], ['void', 'Void']];
const SHELF = 'almagest.universes';
export const MOST_SAVES = 200;
export const FIRST: Made = { id: 0, name: 'First', seed: USUAL_UNIVERSE, start: 'spiral' };

const text = (x: unknown) => typeof x === 'string' ? x.trim().slice(0, 40) : '';
/** What a file or the shelf says is a stranger's: whatever is no universe is left out. */
export function readMade(x: unknown): Made | null {
  const v = x as (Partial<Made> & { tiles?: unknown }) | null;
  if (!v || typeof v !== 'object' || !isUniverse(v.seed) || !text(v.name)) return null;
  const last = readView(v.last);
  const how: Settings = {}; setCommon(how, commonIn(v));
  const world = typeof v.world === 'number' && Number.isInteger(v.world) && v.world >= 0 && v.world <= 254 ? v.world : undefined;
  const changes = Array.isArray(v.changes) ? v.changes.slice(0, MOST_CHANGES).filter((c): c is ChangeRecord => soundChange(c) && !refusal(c)).map(cloneChange) : [];
  const tiles = Array.isArray(v.tiles)
    ? v.tiles.slice(0, 64).map(t => t && typeof t === 'object' && 'deltas' in t && (t as GroundTileDiff).deltas instanceof Int32Array ? cloneGroundTile(t as GroundTileDiff) : deserializeGroundTile(t))
      .filter((t): t is GroundTileDiff => !!t && !isZeroTile(t.deltas))
    : [];
  return {
    id: Number.isSafeInteger(v.id) && v.id! > 0 ? v.id! : 0,
    name: text(v.name), seed: v.seed, start: STARTING.find(s => s[0] === v.start)?.[0] ?? 'spiral',
    ...how,
    ...(world !== undefined ? { world } : {}),
    ...(last ? { last } : {}),
    ...(changes.length ? { changes } : {}),
    ...(tiles.length ? { tiles } : {}),
  };
}
type Store = Pick<Storage, 'getItem' | 'setItem'>;
interface Shelf { list: Made[]; unread: unknown[] }
const asText = (m: Made) => JSON.stringify(m);
function readShelf(store: Store): Result<Shelf, SaveFault> {
  const kept = attempt(() => store.getItem(SHELF), storageFault);
  if (!kept.ok) return kept;
  if (kept.value === null) return succeeded({ list: [], unread: [] });
  const text = kept.value, parsed = attempt(() => JSON.parse(text) as unknown, (): SaveFault => ({ kind: 'damaged list' }));
  if (!parsed.ok) return parsed;
  if (!Array.isArray(parsed.value)) return failed({ kind: 'damaged list' });
  const shelf: Shelf = { list: [], unread: [] };
  for (const x of parsed.value as unknown[]) {
    const newer = Number((x as { format?: unknown } | null)?.format) > SAVE_FORMAT, made = newer ? null : readMade(x);
    if (made) shelf.list.push(made); else shelf.unread.push(x);
  }
  const taken = new Set(shelf.list.map(m => m.id));
  let next = 1;
  for (const made of shelf.list) {
    if (made.id) continue;
    while (taken.has(next)) next++;
    made.id = next; taken.add(next);
  }
  return succeeded(shelf);
}

export class Universes {
  list: Made[] = [];
  private unread: unknown[] = [];
  private seen = new Map<number, string>();
  fault?: SaveFault;
  private listener?: (fault: SaveFault) => void;
  set hear(listener: (fault: SaveFault) => void) { this.listener = listener; if (this.fault) listener(this.fault); }
  constructor(private readonly store?: Store) {
    if (!store) { this.fault = { kind: 'storage refused' }; return; }
    const shelf = readShelf(store);
    if (!shelf.ok) { this.fault = shelf.error; return; }
    this.list = shelf.value.list; this.unread = shelf.value.unread; this.remember();
  }
  private fail(fault: SaveFault): Result<never, SaveFault> { this.fault = fault; this.listener?.(fault); return failed(fault); }
  private remember() { this.seen = new Map(this.list.map(m => [m.id, asText(m)])); }
  get left(): Left | null { return readLeft(this.store); }
  leave(l: Left): Result<void, SaveFault> {
    const store = this.store;
    if (!store) return this.fail({ kind: 'storage refused' });
    const done = attempt(() => store.setItem(LEFT, JSON.stringify(l)), storageFault);
    return done.ok ? done : this.fail(done.error);
  }
  newId(): number {
    const a = new Uint32Array(1);
    do crypto.getRandomValues(a); while (!(a[0]! >>> 1) || this.of(a[0]! >>> 1));
    return a[0]! >>> 1;
  }
  get full() { return this.list.length >= MOST_SAVES; }
  private setAside(store: Store): Result<void, SaveFault> {
    return attempt(() => {
      let n = 1;
      while (store.getItem(`${SHELF}.damaged.${n}`) !== null) n++;
      store.setItem(`${SHELF}.damaged.${n}`, store.getItem(SHELF)!);
    }, storageFault);
  }
  private merge(now: Shelf) {
    const theirs = new Map(now.list.map(m => [m.id, m]));
    this.list = this.list.filter(mine => {
      const was = this.seen.get(mine.id), other = theirs.get(mine.id);
      if (was === undefined || asText(mine) !== was) return true;
      if (!other) return false;
      for (const key of Object.keys(mine)) Reflect.deleteProperty(mine, key);
      Object.assign(mine, other);
      return true;
    });
    for (const other of now.list) if (!this.seen.has(other.id) && !this.list.some(m => m.id === other.id)) this.list.push(other);
    this.unread = now.unread;
  }
  write(): Result<void, SaveFault> {
    const store = this.store;
    if (!store) return this.fail({ kind: 'storage refused' });
    let shelf = readShelf(store);
    if (!shelf.ok) {
      if (shelf.error.kind !== 'damaged list') return this.fail(shelf.error);
      const aside = this.setAside(store);
      if (!aside.ok) return this.fail(aside.error);
      shelf = succeeded({ list: [], unread: [] });
    }
    this.merge(shelf.value);
    const done = attempt(() => store.setItem(SHELF, JSON.stringify([...this.list.map(serial), ...this.unread])), storageFault);
    if (!done.ok) return this.fail(done.error);
    this.remember();
    this.fault = undefined;
    return done;
  }
  put(made: Made): Result<void, SaveFault> { this.list = [made, ...this.list]; return this.write(); }
  add(m: Omit<Made, 'id'>): Made { const made = { ...m, id: this.newId() }; this.put(made); return made; }
  drop(id: number): Result<void, SaveFault> { this.list = this.list.filter(m => m.id !== id); return this.write(); }
  of(id: number): Made | undefined { return id === FIRST.id ? FIRST : this.list.find(m => m.id === id); }
}
const serial = (m: Made) => m.tiles?.length ? { ...m, tiles: m.tiles.map(serializeGroundTile) } : m;
/** One universe as a file: no date and no name of this device. */
export const toFile = (m: Made) => {
  const { last, name, seed, start, world, changes, tiles } = m;
  const { when: _when, name: _name, ...rest } = last ?? {} as SavedView;
  const how: Settings = {}; void _when; void _name; setCommon(how, commonIn(m));
  return JSON.stringify({
    almagest: 'universe', version: 1, ...(world !== undefined ? { world } : {}), name, seed, start, ...how,
    ...(last ? { last: rest } : {}),
    ...(changes?.length ? { changes } : {}),
    ...(tiles?.length ? { tiles: tiles.map(serializeGroundTile) } : {}),
  });
};
export function fromFile(json: string): Made | null {
  if (json.length > MOST_JSON) return null;
  try { const x = JSON.parse(json) as { almagest?: unknown; last?: object }; return x?.almagest === 'universe' ? readMade({ ...x, ...(x.last ? { last: { when: 0, name: '', ...x.last } } : {}) }) : null; } catch { return null; }
}
export function openUniverseFile(json: string, resolvers?: SaveResolvers): { made: Made; opened: OpenSaveResult } | null {
  const made = fromFile(json);
  const opened = openSave(json, resolvers);
  return made && opened ? { made, opened } : null;
}
export interface ReadFile { made: Made; refused: number; newerWorld: boolean }
export function readFile(text: string): Result<ReadFile, SaveFault> {
  if (text.length > MOST_JSON) return failed({ kind: 'file too large' });
  const damaged: SaveFault = { kind: 'damaged file' }, foreign: SaveFault = { kind: 'foreign file' };
  const parsed = attempt(() => JSON.parse(text) as { almagest?: unknown; version?: unknown } | null, () => /"almagest"\s*:\s*"universe"/.test(text) ? damaged : foreign);
  if (!parsed.ok) return parsed;
  if (parsed.value?.almagest !== 'universe') return failed(foreign);
  if (Number(parsed.value.version) > SAVE_FORMAT) return failed({ kind: 'newer format' });
  const read = openUniverseFile(text);
  if (!read) return failed(damaged);
  const mismatch = read.opened.worldMismatch?.saved;
  return succeeded({ made: read.made, refused: read.opened.refused.length, newerWorld: typeof mismatch === 'number' && mismatch > WORLD });
}
export interface SaveRow { id: number; name: string; when?: number; where?: SavedView; changes: number; bytes: number }
export function saveRow(m: Made, store: UniverseChanges): SaveRow {
  return { id: m.id, name: m.name, ...m.last?.when ? { when: m.last.when } : {}, ...m.last ? { where: m.last } : {}, changes: store.size, bytes: packSave(buildSave({ changes: store, moment: 0n })).length };
}
/** Any seed there is, each as likely. */
export const randomSeed = () => { const a = new Uint32Array(1); do crypto.getRandomValues(a); while (!isUniverse(a[0]! >>> 1)); return a[0]! >>> 1; };

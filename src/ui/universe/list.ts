import { startOf, type Start } from '../../universe/starts';
import { LEFT, readLeft, type Left } from '../saving/left';
import { compactMadeLast, savedWorldViewOf, viewOfSavedWorld } from '../saving/view';
import { commonIn, setCommon, type Settings } from '../../universe/common';
import { compactChange } from '../../names/change/record';
import { cloneChange, soundChange, type ChangeRecord } from '../../names/change/updates';
import { cloneGroundTile, compactGroundTile, deserializeGroundTile, isZeroTile, serializeGroundTile, type GroundTileDiff } from '../../names/place/ground-tile';
import { buildSave, packSave, readUniverseSave, unpackSave, type SaveResolvers, type UniverseSave } from '../../names/saving/write';
import { MAX_PACKED_SAVE_BYTES } from '../../names/saving/archive';
import { MAGIC } from '../../names/saving/bytes';
import type { UniverseChanges } from '../../names/change/updates';
import { MOST_CHANGES, MOST_JSON, MOST_TILES, refusal } from '../../names/saving/check';
import { fromText, WORLD } from '../../names/place/description/text';
import { USUAL_UNIVERSE, isUniverse } from '../../core/random/universe';
import { FIRST_LAWS } from '../../universe/address/home';
import type { SavedWorldView as SavedView } from '../../session/world-face';
import { SAVE_FORMAT } from '../../names/saving/format';
import { openSavedChanges } from '../../session/saving/history';
import { readSaveHeader, readShelf, SHELF, type SaveHeader } from './shelf';
import { storageFault, type SaveFault } from '../../names/saving/fault';
import { attempt, failed, succeeded, type Result } from '../../core/result';

export interface Made extends SaveHeader {
  world?: number;
  changes?: ChangeRecord[];
  tiles?: GroundTileDiff[];
}
export const STARTING: readonly [Start, string][] = [['spiral', 'Spiral galaxy'], ['barred', 'Barred galaxy'], ['elliptical', 'Elliptical galaxy'], ['cluster', 'Cluster'], ['void', 'Void']];
export const MOST_SAVES = 200;
export const FIRST: Made = { id: 0, name: 'First', seed: USUAL_UNIVERSE, start: 'spiral', world: WORLD, ...FIRST_LAWS };

export function readMade(raw: unknown, validated?: Pick<Made, 'changes' | 'tiles'>): Made | null {
  const header = readSaveHeader(raw);
  return header && readDetails(header, raw, validated);
}

function readDetails(header: SaveHeader, raw: unknown, validated?: Pick<Made, 'changes' | 'tiles'>): Made {
  const v = raw as Partial<Made>;
  const world = typeof v.world === 'number' && Number.isInteger(v.world) && v.world >= 0 && v.world <= 254 ? v.world : undefined;
  const changes = validated ? validated.changes ?? [] : Array.isArray(v.changes) ? v.changes.slice(0, MOST_CHANGES).filter((c): c is ChangeRecord => soundChange(c) && !refusal(c)).map(cloneChange) : [];
  const tiles = validated ? validated.tiles ?? [] : Array.isArray(v.tiles)
    ? v.tiles.slice(0, MOST_TILES).map(t => t && typeof t === 'object' && 'deltas' in t && (t as GroundTileDiff).deltas instanceof Int32Array ? cloneGroundTile(t as GroundTileDiff) : deserializeGroundTile(t))
      .filter((t): t is GroundTileDiff => !!t && !isZeroTile(t.deltas))
    : [];
  return {
    ...header,
    ...(world !== undefined ? { world } : {}),
    ...(changes.length ? { changes } : {}),
    ...(tiles.length ? { tiles } : {}),
  };
}
type Store = Pick<Storage, 'getItem' | 'setItem'>;
const asText = (m: Made) => JSON.stringify(m);

export class Universes {
  list: Made[] = [];
  private seen = new Map<number, string>();
  fault?: SaveFault;
  private listener?: (fault: SaveFault) => void;
  set hear(listener: (fault: SaveFault) => void) { this.listener = listener; if (this.fault) listener(this.fault); }
  constructor(private readonly store?: Store) {
    if (!store) { this.fault = { kind: 'storage refused' }; return; }
    const shelf = readShelf(store);
    if (!shelf.ok) { this.fault = shelf.error; return; }
    this.list = shelf.value.entries.map(({ header, raw }) => readDetails(header, raw));
    this.remember();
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
  private merge(list: readonly Made[], now: readonly Made[]) {
    const theirs = new Map(now.map(made => [made.id, made]));
    const merged = list.flatMap(mine => {
      const was = this.seen.get(mine.id), other = theirs.get(mine.id);
      if (was === undefined || asText(mine) !== was) return [mine];
      return other ? [other] : [];
    });
    for (const other of now) if (!this.seen.has(other.id) && !merged.some(made => made.id === other.id)) merged.push(other);
    return merged;
  }
  write(list = this.list): Result<void, SaveFault> {
    const store = this.store;
    if (!store) return this.fail({ kind: 'storage refused' });
    let shelf = readShelf(store);
    if (!shelf.ok) {
      if (shelf.error.kind !== 'damaged list') return this.fail(shelf.error);
      const aside = this.setAside(store);
      if (!aside.ok) return this.fail(aside.error);
      shelf = succeeded({ entries: [], unread: [] });
    }
    const merged = this.merge(list, shelf.value.entries.map(({ header, raw }) => readDetails(header, raw)));
    const done = attempt(() => store.setItem(SHELF, JSON.stringify([...merged.map(serial), ...shelf.value.unread])), storageFault);
    if (!done.ok) return this.fail(done.error);
    const previous = new Map(list.map(made => [made.id, made]));
    this.list = merged.map(made => {
      const own = previous.get(made.id);
      if (!own || own === made) return made;
      for (const key of Object.keys(own)) Reflect.deleteProperty(own, key);
      return Object.assign(own, made);
    });
    this.remember();
    this.fault = undefined;
    return done;
  }
  add(m: Omit<Made, 'id'>, id = this.newId()): Result<Made, SaveFault> {
    if (this.full) return failed({ kind: 'too many saves' });
    const made = { ...m, id }, done = this.put(made);
    return done.ok ? succeeded(made) : done;
  }
  put(made: Made): Result<void, SaveFault> { return this.write([made, ...this.list]); }
  drop(id: number): Result<void, SaveFault> { return this.write(this.list.filter(m => m.id !== id)); }
  of(id: number): Made | undefined { return id === FIRST.id ? FIRST : this.list.find(m => m.id === id); }
}
const serial = (m: Made) => ({
  ...m,
  ...(m.changes?.length ? { changes: m.changes.map(compactChange) } : {}),
  ...(m.tiles?.length ? { tiles: m.tiles.map(serializeGroundTile) } : {}),
});

export function saveOfMade(made: Made, store?: UniverseChanges): UniverseSave {
  const { moment, view } = viewOfSavedWorld(made.last);
  const folded = store ? store.folded() : {
    changes: made.changes ? made.changes.map(compactChange) : [],
    tiles: made.tiles ? made.tiles.map(compactGroundTile) : [],
  };
  const how: Settings = {};
  setCommon(how, store ? store.recipe : commonIn(made));
  const name = made.name.trim().slice(0, 40);
  return {
    format: SAVE_FORMAT,
    ...(made.world !== undefined ? { world: made.world } : {}),
    seed: made.seed,
    moment,
    ...how,
    ...(made.start !== 'spiral' ? { start: made.start } : {}),
    ...(name ? { name } : {}),
    ...(view ? { view } : {}),
    changes: folded.changes,
    tiles: folded.tiles,
  };
}

export function madeFromSave(save: UniverseSave): Made {
  const how: Settings = {};
  setCommon(how, commonIn(save));
  const rawLast = savedWorldViewOf(save);
  const last = rawLast ? compactMadeLast(rawLast) : undefined;
  return {
    id: 0,
    name: save.name || `Universe ${save.seed}`,
    seed: save.seed,
    start: startOf(save.start ?? null),
    ...how,
    ...(save.world !== undefined ? { world: save.world } : {}),
    ...(last ? { last } : {}),
    ...(save.changes.length ? { changes: save.changes.map(compactChange) } : {}),
    ...(save.tiles.length ? { tiles: save.tiles.map(compactGroundTile) } : {}),
  };
}

type FileHeader = { almagest?: unknown; version?: unknown };
export interface ReadFile { save: UniverseSave; made: Made; refused: number; newerWorld: boolean }

function readSaveLinkText(text: string): Result<UniverseSave, SaveFault> {
  const match = /#save=([A-Za-z0-9_-]+)/.exec(text);
  if (!match) return failed({ kind: 'foreign file' });
  const bytes = fromText(match[1]!, MAX_PACKED_SAVE_BYTES);
  if (!bytes) return failed({ kind: 'damaged file' });
  if (bytes.length >= 5 && MAGIC.every((byte, index) => bytes[index] === byte) && bytes[4]! > SAVE_FORMAT) {
    return failed({ kind: 'newer format' });
  }
  const unpacked = unpackSave(bytes);
  return unpacked ? succeeded(unpacked) : failed({ kind: 'damaged file' });
}

export function readFile(text: string, resolvers?: SaveResolvers): Result<ReadFile, SaveFault> {
  if (text.length > MOST_JSON) return failed({ kind: 'file too large' });
  const damaged: SaveFault = { kind: 'damaged file' }, foreign: SaveFault = { kind: 'foreign file' };
  let save: UniverseSave | null;
  if (!text.trimStart().startsWith('{') && text.includes('#save=')) {
    const linked = readSaveLinkText(text);
    if (!linked.ok) return linked;
    save = linked.value;
  } else {
    const parsed = attempt(() => JSON.parse(text) as FileHeader | null, () => /"almagest"\s*:\s*"universe"/.test(text) ? damaged : foreign);
    if (!parsed.ok) return parsed;
    if (!parsed.value || typeof parsed.value !== 'object' || Array.isArray(parsed.value) || parsed.value.almagest !== 'universe') return failed(foreign);
    if (Number(parsed.value.version) > SAVE_FORMAT) return failed({ kind: 'newer format' });
    save = readUniverseSave(parsed.value);
    if (!save) return failed(damaged);
  }
  const opened = openSavedChanges(save, resolvers);
  if (!opened.ok) return failed(damaged);
  const mismatch = opened.value.worldMismatch?.saved;
  return succeeded({
    save: opened.value.save,
    made: madeFromSave(opened.value.save),
    refused: opened.value.refused.length,
    newerWorld: typeof mismatch === 'number' && mismatch > WORLD,
  });
}

export interface SaveRow { id: number; name: string; when?: number; where?: SavedView; changes: number; bytes: number }
export function saveRow(m: Made, store: UniverseChanges): SaveRow {
  return { id: m.id, name: m.name, ...m.last?.when ? { when: m.last.when } : {}, ...m.last ? { where: m.last } : {}, changes: store.size, bytes: packSave(buildSave({ changes: store, moment: 0n })).length };
}
export const randomSeed = () => { const a = new Uint32Array(1); do crypto.getRandomValues(a); while (!isUniverse(a[0]! >>> 1)); return a[0]! >>> 1; };

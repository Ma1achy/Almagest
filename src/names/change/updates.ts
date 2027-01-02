import { AS_MADE } from '../../universe/address/faces';
import { commonIn, setCommon, type Common, type Settings } from '../../universe/common';
import {
  addedId, addressKey, addressScope, bodyAddrKey, cloneAddress, groundTileKey,
  type ChangeAddress, type ChangeScope, type ChangeStar, type GroundTileId,
} from './address';
import { changeTargetKey, cloneChange, compactChange, isTile, registeredField, sameValue, type ChangeItem, type ChangeRecord, type ChangeValue, type UnplacedChange } from './record';
import { ChangeIndex, cloneItem, compactItem, slotOf, tileSlot, type StarKeyed } from './index';
import { ChangeNotices } from './notice';
import type { ChangeLog, LogEntry, KeyedChange, Snapshot, Step } from './log';
import { cloneGroundTile, compactGroundTile, isZeroTile, type GroundTileDiff } from '../place/ground-tile';
import { mix } from '../../core/random/mix';
import { USUAL_UNIVERSE } from '../../core/random/universe';
import { WORLD } from '../place/description/text';
import type { GalaxyAt } from '../../universe/address/index';
import { holds, placeKey, placeParts, starKeyOf, touches } from '../../universe/address/place-key';

export { cloneChange, soundChange } from './record';
export type { ChangeOp, ChangeRecord, ChangeValue, UnplacedChange } from './record';

export const MOST_STEPS = 200;
export function universeKey(seed: number, recipe: Settings = {}): string {
  const settings: Settings = {};
  setCommon(settings, commonIn(recipe));
  const how = Object.entries(settings).sort(([a], [b]) => a < b ? -1 : 1);
  return how.length ? `${seed}|${JSON.stringify(how)}` : String(seed);
}
export const saveKey = (save: number): string => `save:${save}`;

export interface UniverseChangesOptions {
  seed?: number;
  world?: number;
  recipe?: Settings;
  save?: number;
  log?: ChangeLog;
  lane?: number;
}
export interface Clash { key: string; own: ChangeItem | undefined; theirs: ChangeItem }

export class UniverseChanges {
  readonly seed: number;
  readonly key: string;
  world: number;
  private readonly recipeSettings: Settings = {};
  log?: ChangeLog;
  lane: number;
  private readonly notices = new ChangeNotices(key => this.item(key), sameItem);
  private readonly own = new ChangeIndex(key => this.notices.changing(key));
  private readonly over = new ChangeIndex(key => this.notices.changing(key));
  private lookedName: string | null = null;
  private undoSteps: Step[] = [];
  private redoSteps: Step[] = [];
  private pending: KeyedChange[] | null = null;
  private dragged: string | null = null;
  private nextNumber = 1;
  private nextOrder = 1;
  clock: () => bigint = () => 0n;
  private nextStep = 1;
  private revision = 0;
  private readonly unplacedMap = new Map<string, UnplacedChange>();

  constructor(options: UniverseChangesOptions = {}) {
    this.seed = options.seed ?? USUAL_UNIVERSE;
    this.world = options.world ?? WORLD;
    if (options.recipe) setCommon(this.recipeSettings, commonIn(options.recipe));
    this.key = options.save ? saveKey(options.save) : universeKey(this.seed, this.recipeSettings);
    this.log = options.log;
    this.lane = options.lane ?? 0;
  }

  get recipe(): Common { return commonIn(this.recipeSettings); }
  setRecipe(recipe: Settings): void { setCommon(this.recipeSettings, commonIn(recipe)); }
  get universe(): string { return universeKey(this.seed, this.recipeSettings); }
  get version(): number { return this.revision; }
  private named?: { readonly version: number; readonly state: string };
  get state(): string {
    if (this.named?.version === this.revision) return this.named.state;
    const state = this.nameOf(() => true);
    this.named = { version: this.revision, state };
    return state;
  }
  // source: OURS, a world is made by its star and the bodies beside it, so the edits of its whole star and of its galaxy name it, and those of other stars do not
  stateAt(address: string): string {
    const whole = starKeyOf(address) ?? address;
    return this.nameOf(item => touches([addressKey(item.address)], whole));
  }
  private nameOf(counts: (item: ChangeItem) => boolean): string {
    const all = [this.own, this.over].map(index => [...index.all].filter(([, item]) => counts(item)).sort(([a], [b]) => a < b ? -1 : 1));
    if (!all.some(({ length }) => length)) return AS_MADE;
    const letters = Array.from(JSON.stringify(all), letter => letter.codePointAt(0)!);
    return [1, 2].map(from => letters.reduce((h, letter) => mix(h, letter), from)).join('/');
  }
  get canUndo(): boolean { return this.undoSteps.length > 0; }
  get canRedo(): boolean { return this.redoSteps.length > 0; }
  get undoId(): string | undefined { return this.undoSteps.at(-1)?.id; }
  get redoId(): string | undefined { return this.redoSteps.at(-1)?.id; }
  get size(): number { return this.own.size; }
  get unplaced(): UnplacedChange[] { return [...this.unplacedMap.values()]; }


  private nextAdded(): number { const n = this.nextNumber++; return this.lane ? n * 64 + this.lane : n; }
  allocateThingId(): string { return addedId(this.nextAdded()); }
  allocateBodyId(host: string, kind: 'planet' | 'moon' | 'twin' | 'belt' | 'star'): string {
    const n = this.nextAdded();
    return kind === 'star' ? `B#${n}` : `${host}${kind === 'belt' ? '~' : kind === 'planet' ? '' : '-'}#${n}`;
  }
  private seen(x: ChangeItem | undefined) {
    if (!x) return;
    if (x.order !== undefined && x.order < OLD_ADDED) this.nextOrder = Math.max(this.nextOrder, (this.lane ? Math.floor(x.order / 64) : x.order) + 1);
    for (const id of [x.address.body, x.address.thing]) {
      if (!id) continue;
      for (const m of id.matchAll(/#([1-9]\d*)/g)) {
        const n = Number(m[1]);
        if (n < OLD_ADDED) this.nextNumber = Math.max(this.nextNumber, (this.lane ? Math.floor(n / 64) : n) + 1);
      }
    }
  }


  private item(key: string): ChangeItem | undefined { return this.over.get(key) ?? this.own.get(key); }
  moved(hear: (addresses: readonly string[]) => void): () => void { return this.notices.moved(hear); }
  atAddress(address: string) {
    const keys = new Set(this.own.exact(address));
    for (const key of this.over.exact(address) ?? []) keys.add(key);
    const records: ChangeRecord[] = [], tiles = this.tilesAt(address);
    for (const key of [...keys].sort()) {
      const item = this.item(key)!;
      if (isTile(item)) tiles.set(groundTileKey(item.address.ground), item);
      else records.push(cloneChange(item));
    }
    return { records, tiles, tile: (ground: GroundTileId) => {
      const tile = tiles.get(groundTileKey(ground));
      return tile && cloneGroundTile(tile);
    } };
  }
  placementsAt(address: string): readonly ChangeRecord[] {
    const parts = placeParts(address);
    if (!parts.ok || !parts.value.star || !parts.value.body) return [];
    const { galaxy, star } = parts.value;
    const starAddress = placeKey({ galaxy, star });
    const keys = new Set(this.own.starKeysAt(starAddress));
    for (const key of this.over.starKeysAt(starAddress) ?? []) keys.add(key);
    const records: ChangeRecord[] = [];
    for (const key of keys) {
      const item = this.item(key);
      if (item && !isTile(item) && item.address.thing && holds(address, addressKey(item.address))) records.push(cloneChange(item));
    }
    return records;
  }

  galaxyEdits(galaxy: GalaxyAt): Record<string, ChangeValue> | undefined {
    if (!this.own.galaxy(galaxy) && !this.over.galaxy(galaxy)) return undefined;
    const out = this.over.galaxyValues(galaxy, this.own.galaxyValues(galaxy));
    return Object.keys(out).length ? out : undefined;
  }
  hasGalaxyEdits(galaxy: GalaxyAt): boolean { return !!this.galaxyEdits(galaxy); }
  private starItems(galaxy: GalaxyAt, star: StarKeyed): ChangeItem[] {
    const keys = new Set(this.own.starKeys(galaxy, star));
    for (const k of this.over.starKeys(galaxy, star) ?? []) keys.add(k);
    return [...keys].map(k => this.item(k)!);
  }
  systemEdits(galaxy: GalaxyAt, star: StarKeyed): Record<string, number | string> | undefined {
    if (!this.own.starKeys(galaxy, star) && !this.over.starKeys(galaxy, star)) return undefined;
    const out: Record<string, number | string> = {};
    let any = false;
    for (const x of this.starItems(galaxy, star)) {
      if (isTile(x)) continue;
      const path = systemPath(x);
      if (!path) continue;
      if (x.op === 'remove') out[path] = 1; else if (x.value !== undefined && typeof x.value !== 'boolean') out[path] = x.value; else continue;
      any = true;
    }
    return any ? out : undefined;
  }
  groundTile(galaxy: GalaxyAt, star: StarKeyed, body: string, face: number, level: number, i: number, j: number): GroundTileDiff | undefined {
    const at = { face, level, i, j };
    return this.over.tile(galaxy, star, body, at) ?? this.own.tile(galaxy, star, body, at);
  }
  groundTilesForBody(galaxy: GalaxyAt, star: StarKeyed, body: string): GroundTileDiff[] {
    return [...this.tilesAt(bodyAddrKey(galaxy, star, body)).values()];
  }
  private tilesAt(address: string) {
    const tiles = new Map(this.own.tilesAt(address));
    for (const [key, tile] of this.over.tilesAt(address) ?? []) tiles.set(key, tile);
    return tiles;
  }
  thingChanges(galaxy: GalaxyAt, star: StarKeyed, body: string, ground: GroundTileId): ChangeRecord[] | undefined {
    const keys = new Set(this.own.cell(galaxy, star, body, ground));
    for (const k of this.over.cell(galaxy, star, body, ground) ?? []) keys.add(k);
    return keys.size ? [...keys].map(k => this.item(k) as ChangeRecord) : undefined;
  }
  changedStars(galaxy: GalaxyAt): ChangeStar[] { return [...this.over.starsIn(galaxy, this.own.starsIn(galaxy)).values()]; }
  changedBodies(galaxy: GalaxyAt, star: StarKeyed): string[] {
    return [...new Set(this.starItems(galaxy, star).flatMap(x => x.address.body && !(!isTile(x) && x.address.thing) ? [x.address.body] : []))];
  }
  thingsOf(galaxy: GalaxyAt, star: StarKeyed): ChangeRecord[] { return this.starItems(galaxy, star).filter((x): x is ChangeRecord => !isTile(x) && !!x.address.thing); }
  seenAt(galaxy: GalaxyAt, star?: StarKeyed): { changes: ChangeRecord[]; tiles: GroundTileDiff[] } {
    const changes: ChangeRecord[] = [], tiles: GroundTileDiff[] = [];
    const g = new Map(this.own.galaxy(galaxy));
    for (const [k, v] of this.over.galaxy(galaxy) ?? []) g.set(k, v);
    for (const x of [...g.values(), ...star ? this.starItems(galaxy, star) : []]) if (isTile(x)) tiles.push(cloneGroundTile(x)); else changes.push(cloneChange(x));
    return { changes, tiles };
  }


  transaction<T>(fn: () => T, drag = false): T {
    if (this.pending) return fn();
    return this.notices.batch(() => {
      const ops: KeyedChange[] = [];
      this.pending = ops;
      try { return fn(); } finally {
        this.pending = null;
        if (ops.length) this.commit(ops, drag);
      }
    });
  }
  private commit(ops: KeyedChange[], drag: boolean) {
    const top = this.undoSteps.at(-1);
    if (drag && top && top.id === this.dragged && !this.redoSteps.length && ops.every(o => top.ops.some(t => t.key === o.key))) {
      merge(top, ops);
      this.log?.append({ k: 'more', step: { id: top.id, ops } });
      return;
    }
    const step: Step = { id: `${this.lane}.${this.nextStep++}`, ops };
    this.undoSteps.push(step);
    if (this.undoSteps.length > MOST_STEPS) this.undoSteps.shift();
    this.redoSteps = [];
    this.dragged = step.id;
    this.log?.append({ k: 'do', step });
  }
  private apply(key: string, item: ChangeItem | undefined) {
    this.own.put(key, item && cloneItem(item));
    this.unplacedMap.delete(key);
    this.seen(item);
    this.revision++;
  }
  private stamped<T extends ChangeItem | Omit<ChangeRecord, 'since' | 'order'>>(x: T, since: string | undefined) {
    const n = this.nextOrder++;
    return { ...x, since: since ?? String(this.clock()), order: this.lane ? n * 64 + this.lane : n };
  }
  private write(key: string, after: ChangeItem | undefined) {
    this.notices.batch(() => {
      const before = this.own.get(key);
      if (before || after) this.apply(key, after);
      if (this.over.get(key)) {
        this.over.put(key, undefined);
        if (!before && !after) this.revision++;
      }
      if (!before && !after) return;
      const op: KeyedChange = { key, ...before ? { before } : {}, ...after ? { after: this.own.get(key)! } : {} };
      if (this.pending) this.pending.push(op); else this.commit([op], false);
    });
  }

  set(address: ChangeAddress, field: string, value: ChangeValue, seedValue?: ChangeValue): void {
    const key = changeTargetKey(address, field);
    if (seedValue !== undefined && sameValue(value, seedValue)) { this.write(key, undefined); return; }
    const was = this.own.get(key) as ChangeRecord | undefined;
    if (was?.op === 'set' && was.value === value) {
      this.notices.batch(() => { if (this.over.get(key)) { this.over.put(key, undefined); this.revision++; } });
      return;
    }
    this.write(key, this.stamped({ op: 'set' as const, address: cloneAddress(address), field, value }, undefined));
  }
  unset(address: ChangeAddress, field: string): void { this.write(changeTargetKey(address, field), undefined); }
  add(address: ChangeAddress, value: ChangeValue): ChangeAddress {
    const at = cloneAddress(address);
    if (at.ground && !at.thing) at.thing = this.allocateThingId();
    this.write(changeTargetKey(at, ''), this.stamped({ op: 'add' as const, address: at, field: '', value }, undefined));
    return at;
  }
  takeAway(address: ChangeAddress): void { this.write(changeTargetKey(address, ''), this.stamped({ op: 'remove' as const, address: cloneAddress(address), field: '' }, undefined)); }
  restore(address: ChangeAddress): void {
    const key = changeTargetKey(address, '');
    if ((this.item(key) as ChangeRecord | undefined)?.op === 'remove') this.write(key, undefined);
  }
  drop(address: ChangeAddress, hangs: (body: string) => boolean = () => false): void {
    const keys = new Set(this.own.under(address).concat(this.over.under(address)));
    if (address.star && address.body && !address.thing) {
      for (const k of [...this.own.starKeys(address.galaxy, address.star) ?? [], ...this.over.starKeys(address.galaxy, address.star) ?? []]) {
        const body = this.item(k)!.address.body;
        if (body && hangs(body)) keys.add(k);
      }
    }
    this.transaction(() => { for (const k of keys) this.write(k, undefined); });
  }
  setGroundTile(tile: GroundTileDiff): void { this.write(tileSlot(tile.address), isZeroTile(tile.deltas) ? undefined : this.stamped(tile, undefined)); }
  revert(key: string): boolean {
    const x = this.own.get(key);
    if (!x) return false;
    if (!isTile(x) && x.op === 'add') this.drop(x.address); else this.write(key, undefined);
    return true;
  }

  private turn(step: Step, back: boolean): KeyedChange[] {
    const moved: KeyedChange[] = [];
    const ops = back ? [...step.ops].reverse() : step.ops;
    for (const op of ops) {
      const [from, to] = back ? [op.after, op.before] : [op.before, op.after];
      if (!sameItem(this.own.get(op.key), from)) continue;
      this.apply(op.key, to);
      moved.push({ key: op.key, ...to ? { after: to } : {} });
    }
    return moved;
  }
  undo(): boolean { return this.move(this.undoSteps, this.redoSteps, true); }
  redo(): boolean { return this.move(this.redoSteps, this.undoSteps, false); }
  private move(from: Step[], to: Step[], back: boolean): boolean {
    const step = from.pop();
    if (!step) return false;
    return this.notices.batch(() => {
      const moved = this.turn(step, back);
      to.push(step);
      this.dragged = null;
      this.log?.append({ k: back ? 'undo' : 'redo', id: step.id, step: { id: step.id, ops: moved } });
      return true;
    });
  }


  get looking(): string | null { return this.lookedName; }
  look(name: string, changes: readonly ChangeRecord[], tiles: readonly GroundTileDiff[] = []): void {
    this.notices.batch(() => {
      this.over.clear();
      for (const x of [...changes, ...tiles]) {
        const key = slotOf(x), mine = this.own.get(key);
        this.seen(x);
        if (!mine || !sameItem(mine, x)) this.over.put(key, cloneItem(x as ChangeItem));
      }
      this.lookedName = this.over.size ? name : null;
      this.revision++;
    });
  }
  unlook(): void {
    if (!this.lookedName && !this.over.size) return;
    this.notices.batch(() => { this.over.clear(); this.lookedName = null; this.revision++; });
  }
  clashes(): Clash[] { return [...this.over.all].flatMap(([key, theirs]) => this.own.get(key) ? [{ key, own: this.own.get(key), theirs }] : []); }
  keep(theirs: readonly string[] = []): number {
    let n = 0;
    const take = [...this.over.all].filter(([key]) => !this.own.get(key) || theirs.includes(key));
    this.transaction(() => { for (const [key, item] of take) { this.write(key, this.stamped(item, item.since)); n++; } });
    if (!this.over.size) this.lookedName = null;
    return n;
  }


  visible() { return this.fold(new Map([...this.own.all, ...this.over.all])); }

  folded() { return this.fold(this.own.all); }

  private fold(items: ReadonlyMap<string, ChangeItem>): { changes: ChangeRecord[]; tiles: GroundTileDiff[] } {
    const changes: ChangeRecord[] = [], tiles: GroundTileDiff[] = [];
    for (const [, x] of [...items].sort(([a], [b]) => a < b ? -1 : 1)) if (isTile(x)) tiles.push(compactGroundTile(x)); else changes.push(compactChange(x));
    return { changes, tiles };
  }
  entries(): { key: string; scope: ChangeScope; record?: ChangeRecord; tile?: GroundTileDiff }[] {
    return [...this.own.all].sort(([a], [b]) => a < b ? -1 : 1).map(([key, x]) => isTile(x)
      ? { key, scope: 'ground' as const, tile: x }
      : { key, scope: addressScope(x.address), record: x });
  }
  load(changes: readonly ChangeRecord[], tiles: readonly GroundTileDiff[] = []): void {
    this.hydrate({ v: 1, world: this.world, items: [...changes, ...tiles.filter(t => !isZeroTile(t.deltas))], undo: [], redo: [] }, []);
  }
  snapshot(): Snapshot {
    const compactStep = (s: Step): Step => ({
      id: s.id,
      ops: s.ops.map(o => ({ key: o.key, ...(o.before ? { before: compactItem(o.before) } : {}), ...(o.after ? { after: compactItem(o.after) } : {}) })),
    });
    return {
      v: 1,
      world: this.world,
      items: [...this.own.all.values()].map(compactItem),
      undo: this.undoSteps.map(compactStep),
      redo: this.redoSteps.map(compactStep),
    };
  }
  hydrate(snapshot: Snapshot | undefined, entries: readonly LogEntry[]): void {
    this.notices.batch(() => {
      this.own.clear(); this.unplacedMap.clear(); this.undoSteps = []; this.redoSteps = []; this.dragged = null;
      if (snapshot) {
        this.world = snapshot.world;
        for (const x of snapshot.items) this.apply(slotOf(x), x);
        this.undoSteps = snapshot.undo.slice(); this.redoSteps = snapshot.redo.slice();
        for (const s of [...this.undoSteps, ...this.redoSteps]) this.numbered(s);
      }
      for (const e of entries) this.replay(e);
      this.revision++;
    });
  }
  private numbered(step: Step) {
    const [lane, n] = step.id.split('.').map(Number);
    if (lane === this.lane) this.nextStep = Math.max(this.nextStep, n! + 1);
    for (const op of step.ops) { this.seen(op.before); this.seen(op.after); }
  }
  private replay(e: LogEntry) {
    if (!('id' in e)) {
      this.numbered(e.step);
      for (const op of e.step.ops) this.apply(op.key, op.after);
      const into = e.k === 'more' ? this.undoSteps.find(s => s.id === e.step.id) : undefined;
      if (into) merge(into, e.step.ops);
      else { this.undoSteps.push({ id: e.step.id, ops: e.step.ops.slice() }); if (this.undoSteps.length > MOST_STEPS) this.undoSteps.shift(); this.redoSteps = []; }
      return;
    }
    for (const op of e.step.ops) this.apply(op.key, op.after);
    const id = e.id, back = e.k === 'undo', from = back ? this.undoSteps : this.redoSteps, i = from.findIndex(s => s.id === id);
    if (i >= 0) (back ? this.redoSteps : this.undoSteps).push(...from.splice(i, 1));
  }
  rebase(snapshot: Snapshot | undefined, entries: readonly LogEntry[]): void {
    const all = new UniverseChanges({ seed: this.seed, recipe: this.recipeSettings });
    all.hydrate(snapshot, entries);
    this.notices.batch(() => {
      for (const key of new Set([...this.own.all.keys(), ...all.own.all.keys()])) {
        const to = all.own.get(key);
        if (!sameItem(this.own.get(key), to)) this.apply(key, to);
      }
      this.world = all.world;
    });
  }

  recordUnplaced(items: readonly UnplacedChange[]): void {
    for (const x of items) this.unplacedMap.set(changeTargetKey(x.change.address, x.change.field), { change: cloneChange(x.change), why: x.why });
  }
  recordAt(galaxy: GalaxyAt, star: StarKeyed, path: string): ChangeRecord | undefined {
    return this.starItems(galaxy, star).find((x): x is ChangeRecord => !isTile(x) && systemPath(x) === path);
  }
}

export const OLD_ADDED = 900_000_000;

export function systemPath(x: ChangeRecord): string | null {
  const { body, ground, thing } = x.address;
  if (!body || ground || thing || registeredField(x.field)) return null;
  return x.op === 'add' ? '+' + body : x.op === 'remove' ? '-' + body : `${body}.${x.field}`;
}
function merge(step: Step, ops: readonly KeyedChange[]) {
  for (const op of ops) {
    const at = step.ops.findIndex(o => o.key === op.key);
    if (at < 0) { step.ops.push(op); continue; }
    const before = step.ops[at]!.before;
    step.ops[at] = { key: op.key, ...before ? { before } : {}, ...op.after ? { after: op.after } : {} };
  }
}
function sameItem(a: ChangeItem | undefined, b: ChangeItem | undefined): boolean {
  if (!a || !b) return !a && !b;
  if (a.since !== b.since) return false;
  if (isTile(a) || isTile(b)) return isTile(a) && isTile(b) && a.scaleM === b.scaleM && a.deltas.length === b.deltas.length && a.deltas.every((v, i) => v === b.deltas[i]);
  return a.op === b.op && a.value === b.value && addressKey(a.address) === addressKey(b.address);
}

import {
  addressKey, bodyAddrKey, cloneAddress, galaxyAddrKey, groundAddrKey, groundTileKey, starAddrKey, type ChangeAddress, type GroundTileId,
} from './address';
import { changeTargetKey, cloneChange, isTile, type ChangeItem, type ChangeRecord, type ChangeValue } from './record';
import { cloneGroundTile, type GroundTileDiff } from '../place/ground-tile';
import type { GalaxyAt } from '../../universe/address/index';
import type { StarAt } from '../place/where';

export type StarKeyed = Pick<StarAt, 'in' | 'seed' | 'at'>;
export const tileSlot = (a: GroundTileDiff['address']) => `tile:${bodyAddrKey(a.galaxy, a.star, a.body)}\x1f${groundTileKey(a.ground)}`;
export const slotOf = (x: ChangeItem) => isTile(x) ? tileSlot(x.address) : changeTargetKey(x.address, x.field);
export const cloneItem = <T extends ChangeItem>(x: T): T => (isTile(x) ? cloneGroundTile(x) : cloneChange(x as ChangeRecord)) as T;

interface OfStar { star: StarAt; keys: Set<string> }

export class ChangeIndex {
  readonly all = new Map<string, ChangeItem>();
  private readonly galaxies = new Map<string, Map<string, ChangeRecord>>();
  private readonly stars = new Map<string, OfStar>();
  private readonly starsOf = new Map<string, Set<string>>();
  private readonly tiles = new Map<string, Map<string, GroundTileDiff>>();
  private readonly cells = new Map<string, Set<string>>();

  get size() { return this.all.size; }
  get(key: string) { return this.all.get(key); }

  put(key: string, item: ChangeItem | undefined): void {
    const was = this.all.get(key);
    if (was) this.index(key, was, false);
    if (item) { this.all.set(key, item); this.index(key, item, true); } else this.all.delete(key);
  }
  clear() { this.all.clear(); this.galaxies.clear(); this.stars.clear(); this.starsOf.clear(); this.tiles.clear(); this.cells.clear(); }

  private index(key: string, item: ChangeItem, add: boolean) {
    const a: ChangeAddress = item.address;
    if (!a.star) {
      const g = galaxyAddrKey(a.galaxy); let m = this.galaxies.get(g);
      if (add) { if (!m) this.galaxies.set(g, m = new Map()); m.set((item as ChangeRecord).field, item as ChangeRecord); }
      else { m?.delete((item as ChangeRecord).field); if (m && !m.size) this.galaxies.delete(g); }
      return;
    }
    const g = galaxyAddrKey(a.galaxy), s = starAddrKey(a.galaxy, a.star);
    let of = this.stars.get(s), list = this.starsOf.get(g);
    if (add) {
      if (!of) this.stars.set(s, of = { star: cloneAddress(a).star!, keys: new Set() });
      of.keys.add(key);
      if (!list) this.starsOf.set(g, list = new Set());
      list.add(s);
    } else if (of) {
      of.keys.delete(key);
      if (!of.keys.size) { this.stars.delete(s); list?.delete(s); if (list && !list.size) this.starsOf.delete(g); }
    }
    if (isTile(item)) {
      const body = bodyAddrKey(a.galaxy, a.star, item.address.body), at = groundTileKey(item.address.ground); let m = this.tiles.get(body);
      if (add) { if (!m) this.tiles.set(body, m = new Map()); m.set(at, item); }
      else { m?.delete(at); if (m && !m.size) this.tiles.delete(body); }
    } else if (a.ground && a.body) {
      const cell = groundAddrKey(a.galaxy, a.star, a.body, a.ground); let m = this.cells.get(cell);
      if (add) { if (!m) this.cells.set(cell, m = new Set()); m.add(key); }
      else { m?.delete(key); if (m && !m.size) this.cells.delete(cell); }
    }
  }

  galaxy(g: GalaxyAt): ReadonlyMap<string, ChangeRecord> | undefined { return this.galaxies.get(galaxyAddrKey(g)); }
  galaxyValues(g: GalaxyAt, into: Record<string, ChangeValue> = {}): Record<string, ChangeValue> {
    for (const [field, rec] of this.galaxy(g) ?? []) if (rec.op === 'set' && rec.value !== undefined) into[field] = rec.value;
    return into;
  }
  starKeys(g: GalaxyAt, s: StarKeyed): ReadonlySet<string> | undefined { return this.stars.get(starAddrKey(g, s))?.keys; }
  starsIn(g: GalaxyAt, into = new Map<string, StarAt>()) {
    for (const s of this.starsOf.get(galaxyAddrKey(g)) ?? []) into.set(s, this.stars.get(s)!.star);
    return into;
  }
  tile(g: GalaxyAt, s: StarKeyed, body: string, ground: GroundTileId) { return this.tiles.get(bodyAddrKey(g, s, body))?.get(groundTileKey(ground)); }
  tilesOf(g: GalaxyAt, s: StarKeyed, body: string) { return this.tiles.get(bodyAddrKey(g, s, body)); }
  cell(g: GalaxyAt, s: StarKeyed, body: string, ground: GroundTileId) { return this.cells.get(groundAddrKey(g, s, body, ground)); }
  under(a: ChangeAddress): string[] {
    const prefix = addressKey(a), out: string[] = [];
    for (const key of a.star ? this.starKeys(a.galaxy, a.star) ?? [] : this.all.keys()) {
      const x = this.all.get(key)!, at = isTile(x) ? `${groundAddrKey(x.address.galaxy, x.address.star, x.address.body, x.address.ground)}` : addressKey(x.address);
      if (at === prefix || at.startsWith(prefix + '\0')) out.push(key);
    }
    return out;
  }
}

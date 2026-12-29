import type { Start } from '../../session/galaxy/start';
import { validMoment } from '../../universe/time/clock';
import { commonIn, setCommon, type Settings } from '../../universe/common';
import type { StarSystem } from '../../universe/systems/record';
import { cloneAddress } from '../change/address';
import { cloneChange, soundChange, UniverseChanges, type ChangeRecord, type UnplacedChange } from '../change/updates';
import { applySystem } from '../change/system';
import { cloneGroundTile, deserializeGroundTile, isZeroTile, serializeGroundTile, type GroundTileDiff } from '../place/ground-tile';
import { packSave, readSaveHash, saveHash, unpackSave } from './archive';
import { WORLD } from '../place/description/text';
import type { PlaceCamera, PlaceRecord } from '../place/index';
import { isUniverse } from '../../core/random/universe';
import { describe, MOST_CHANGES, MOST_JSON, MOST_POINTS, MOST_TILES, refusal, type Refused } from './check';
import type { GalaxyAt } from '../../universe/address/index';
import type { StarAt } from '../place/where';
import { attempt } from '../../core/result';
import type { SaveFault } from './fault';
import { SAVE_FORMAT } from './format';

export { packSave, readSaveHash, saveHash, unpackSave };

export { SAVE_FORMAT };
const STARTS: readonly Start[] = ['spiral', 'barred', 'elliptical', 'cluster', 'void'];

export interface SaveView {
  scene: PlaceRecord['scene'];
  system?: PlaceRecord['system'];
  camera: PlaceCamera;
  state?: string;
}

export interface UniverseSave extends Settings {
  format: number;
  world?: number;
  seed: number;
  start?: Start;
  name?: string;
  moment: bigint;
  view?: SaveView;
  changes: ChangeRecord[];
  tiles: GroundTileDiff[];
  refused?: Refused[];
}

export interface WorldMismatch {
  saved: number | 'unknown';
  current: number;
}

export interface OpenSaveResult {
  save: UniverseSave;
  changes: UniverseChanges;
  worldMismatch: WorldMismatch | null;
  unplaced: UnplacedChange[];
  refused: Refused[];
}

export interface BuildSaveInput {
  changes: UniverseChanges;
  moment: bigint;
  view?: SaveView;
  start?: Start;
  name?: string;
  world?: number;
}

export function buildSave({ changes, moment, view, start, name, world }: BuildSaveInput): UniverseSave {
  const { changes: list, tiles } = changes.folded();
  const how: Settings = {};
  setCommon(how, changes.recipe);
  return {
    format: SAVE_FORMAT,
    world: world ?? changes.world,
    seed: changes.seed,
    moment,
    ...how,
    ...(start ? { start } : {}),
    ...(name ? { name: name.trim().slice(0, 40) } : {}),
    ...(view ? { view: structuredClone(view) } : {}),
    changes: list,
    tiles,
  };
}

export function saveToJson(save: UniverseSave): string {
  const how: Settings = {};
  setCommon(how, commonIn(save));
  const payload: Record<string, unknown> = {
    almagest: 'universe',
    version: save.format,
    ...(save.world !== undefined ? { world: save.world } : {}),
    seed: save.seed,
    ...(save.name ? { name: save.name } : {}),
    ...(save.start ? { start: save.start } : {}),
    ...how,
    moment: String(save.moment),
    ...(save.view ? { view: save.view } : {}),
    ...(save.changes.length ? { changes: save.changes } : {}),
    ...(save.tiles.length ? { tiles: save.tiles.map(serializeGroundTile) } : {}),
  };
  return JSON.stringify(payload);
}

export function saveFromJson(json: string): UniverseSave | null {
  if (json.length > MOST_JSON) return null;
  const parsed = attempt(() => JSON.parse(json) as unknown, (): SaveFault => ({ kind: 'damaged file' }));
  return parsed.ok ? readUniverseSave(parsed.value) : null;
}

export function readUniverseSave(raw: unknown): UniverseSave | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const x = raw as Record<string, unknown>;
  if (x.almagest !== 'universe') return null;
  const format = x.version === undefined ? SAVE_FORMAT : x.version;
  if (format !== SAVE_FORMAT) return null;
  const world = x.world;
  if (world !== undefined && (typeof world !== 'number' || !Number.isInteger(world) || world < 0 || world > 254)) return null;
  const refused: Refused[] = [];
  if (!isUniverse(x.seed)) return null;
  const momentRaw = x.moment === undefined ? '0' : x.moment;
  if (!validMoment(momentRaw)) return null;
  const moment = BigInt(momentRaw);
  const name = typeof x.name === 'string' && x.name.trim() ? x.name.trim().slice(0, 40) : undefined;
  const start = typeof x.start === 'string' && STARTS.includes(x.start as Start) ? x.start as Start : undefined;
  const how: Settings = {};
  setCommon(how, commonIn(x as Settings));

  let view: SaveView | undefined;
  if (x.view !== undefined) {
    if (soundView(x.view)) view = structuredClone(x.view);
    else refused.push({ what: 'view', why: 'not a place one can be' });
  }

  const changes: ChangeRecord[] = [];
  if (x.changes !== undefined) {
    if (!Array.isArray(x.changes) || x.changes.length > MOST_CHANGES) return null;
    for (const item of x.changes) {
      if (soundChange(item)) changes.push(cloneChange(item)); else refused.push({ what: describe(item), why: 'not a change that can be read' });
    }
  }

  const tiles: GroundTileDiff[] = [];
  if (x.tiles !== undefined) {
    if (!Array.isArray(x.tiles) || x.tiles.length > MOST_TILES) return null;
    let points = 0;
    for (const item of x.tiles) {
      const side = tileSide(item);
      if ((points += side * side) > MOST_POINTS) { refused.push({ what: 'ground', why: 'more ground than a file may carry' }); break; }
      const tile = deserializeGroundTile(item);
      if (!tile) refused.push({ what: 'ground', why: 'a tile that cannot be read' });
      else if (!isZeroTile(tile.deltas)) tiles.push(tile);
    }
  }

  return {
    format,
    ...(world !== undefined ? { world } : {}),
    seed: x.seed,
    moment,
    ...how,
    ...(name ? { name } : {}),
    ...(start ? { start } : {}),
    ...(view ? { view } : {}),
    changes,
    tiles,
    ...(refused.length ? { refused } : {}),
  };
}
const triple = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
function soundView(v: unknown): v is SaveView {
  const x = v as Partial<SaveView> | null, c = x?.camera;
  return !!x && typeof x === 'object' && !!x.scene && typeof x.scene === 'object' && !!c && triple(c.offset) && Array.isArray(c.turn) && c.turn.length === 4 && c.turn.every(Number.isFinite)
    && Number.isFinite(c.fov) && c.fov > 0 && c.fov < 180 && (c.mode === 'orbit' || c.mode === 'fly');
}
function tileSide(item: unknown): number {
  const data = (item as { data?: unknown } | null)?.data;
  if (typeof data !== 'string') return 0;
  const head = attempt(() => atob(data.slice(0, 4).replace(/-/g, '+').replace(/_/g, '/')), (): SaveFault => ({ kind: 'damaged file' }));
  return head.ok ? head.value.charCodeAt(1) || 0 : 0;
}

export interface SaveResolvers {
  galaxyExists?(galaxy: GalaxyAt): boolean;
  makeSystem?(galaxy: GalaxyAt, star: StarAt): StarSystem | null;
}

export function openSave(input: UniverseSave | string | Uint8Array, resolvers?: SaveResolvers): OpenSaveResult | null {
  const save = input instanceof Uint8Array
    ? unpackSave(input)
    : typeof input === 'string'
      ? (input.includes('#save=') ? readSaveHash(input) : saveFromJson(input))
      : input;
  if (!save) return null;

  const refused = [...save.refused ?? []];
  const changes = save.changes.filter(c => { const why = refusal(c); if (why) refused.push({ what: describe(c), why }); return !why; });
  const store = new UniverseChanges({ seed: save.seed, world: save.world ?? WORLD, recipe: commonIn(save) });
  store.load(changes, save.tiles);
  const worldMismatch: WorldMismatch | null = save.world !== WORLD ? { saved: save.world ?? 'unknown', current: WORLD } : null;
  const unplaced: UnplacedChange[] = [];

  if (resolvers) {
    const checkedStars = new Set<string>();
    for (const rec of changes) {
      if (resolvers.galaxyExists && !resolvers.galaxyExists(rec.address.galaxy)) {
        unplaced.push({ change: cloneChange(rec), why: 'Galaxy is no longer at this address under the current rules' });
        continue;
      }
      if (rec.address.star && resolvers.makeSystem) {
        const sk = JSON.stringify([rec.address.galaxy, rec.address.star.in ?? [rec.address.star.seed, ...rec.address.star.at]]);
        if (checkedStars.has(sk)) continue;
        checkedStars.add(sk);
        const base = resolvers.makeSystem(rec.address.galaxy, rec.address.star);
        if (!base) {
          for (const c of changes) {
            if (!c.address.star) continue;
            const ck = JSON.stringify([c.address.galaxy, c.address.star.in ?? [c.address.star.seed, ...c.address.star.at]]);
            if (ck === sk) unplaced.push({ change: cloneChange(c), why: 'Star is no longer at this address under the current rules' });
          }
        } else {
          const res = applySystem(store, rec.address.galaxy, rec.address.star, base);
          unplaced.push(...res.unplaced);
        }
      }
    }
    for (const tile of save.tiles) {
      if (resolvers.galaxyExists && !resolvers.galaxyExists(tile.address.galaxy)) {
        unplaced.push({
          change: { op: 'set', address: cloneAddress(tile.address), field: 'ground.tile', since: tile.since ?? '0', order: tile.order ?? 0 },
          why: 'Galaxy for ground tile is no longer at this address under the current rules',
        });
      } else if (resolvers.makeSystem) {
        const base = resolvers.makeSystem(tile.address.galaxy, tile.address.star);
        if (!base || !base.bodies.some(b => b.id === tile.address.body)) {
          unplaced.push({
            change: { op: 'set', address: cloneAddress(tile.address), field: 'ground.tile', since: tile.since ?? '0', order: tile.order ?? 0 },
            why: `World ${tile.address.body} for ground tile is no longer in this system`,
          });
        }
      }
    }
    if (unplaced.length) store.recordUnplaced(unplaced);
  }

  return {
    save: {
      ...save,
      changes: changes.map(cloneChange),
      tiles: save.tiles.map(cloneGroundTile),
    },
    changes: store,
    worldMismatch,
    unplaced,
    refused,
  };
}

import { linkBytes } from './link';
import { finite3 } from '../../core/math/finite3';
import { validMoment } from '../../universe/time/clock';
import { MOST_WHOLE, MOST_STATE, WORLD } from './text';
import { cloneChange, soundChange, type ChangeRecord } from '../change/updates';
import { deserializeGroundTile, isZeroTile, type GroundTileDiff } from './ground-tile';
import { USUAL_UNIVERSE } from '../../core/random/universe';
import { decodeStateFromHash, encodeStateToHash } from '../../engine/frame/export';
import { SCENARIO_BY_ID } from '../../makers/galaxy/presets/index';
import type { PersistentGalaxyState } from '../../makers/galaxy/obs';
import { cameraEye, cameraFocalPx, cameraRotationMatrix, defaultCamera, mat3ToQuat, type CameraState } from '../../core/camera/state';
import { ensureParamDefaults } from '../../engine/camera/defaults';
import { readSystem, type SavedSystem } from '../../session/star-systems/system';
import { readEdits } from '../../universe/systems/edit';
import type { Address } from '../../universe/interface';
import { commonIn, setCommon, type Settings } from '../../universe/common';
import { crc } from '../picture/bits';
import { ROOM } from '../picture/tile';
import type { SceneAt } from '../../universe/address/index';
import { galaxyKey, type Vector3 } from './where';
import { attempt, failed, succeeded, type Result } from '../../core/result';
import type { SaveFault } from '../saving/fault';
import { NAMED, LAYER } from './format';
import { fromLayers } from './read-layers';
import type { PlaceFault } from './write';
export { fromText, toText, WORLD } from './text';
export { sceneKeys } from './format';
export { fromLayers } from './read-layers';
export { layersOf, placeHash, writePlace, type PlaceFault } from './write';

export interface PlaceCamera {
    frame?: string; cell?: Vector3; offset: Vector3;
    turn: [number, number, number, number];
  /** Degrees across the height of the picture, as drawn. */ fov: number;
  mode: 'orbit' | 'fly'; walking?: boolean;   level?: boolean;
    about?: string; pivot?: Vector3;
    mirror?: boolean;
}
export interface PlaceRecord extends Settings {
  world: number;
    universe?: number;
  scene: { id: string; seed: number } | { galaxy: Address };
    system?: string | SavedSystem; camera: PlaceCamera; moment: bigint;
    changed?: boolean;
    state?: string;
  changes?: ChangeRecord[];
  tiles?: GroundTileDiff[];
}
export interface SavedPlace { hash: string;   universe?: number; system?: string | SavedSystem; moment: string; place?: { frame: string; cell?: Vector3; offset: Vector3 }; walking?: boolean;   about?: string; changes?: ChangeRecord[] }
export type Missing = 'settings' | 'edits' | 'lens' | 'common' | 'fraction' | 'world';
export interface ReadPlace { record: PlaceRecord;   missing: Missing[] }

export function readPlace(b: Uint8Array): ReadPlace | null {
  if (b.length < 10 || b.length > MOST_WHOLE || b[0] !== 0x41 || !(ROOM.core as readonly number[]).includes(b[1]! & 127)) return null;
  const d = new DataView(b.buffer, b.byteOffset, b.length), more = d.getUint32(2), size = b[1]! & 127, v = 6 + size + LAYER.view, n = v + (b[1]! & 128 ? LAYER.edits : 0);
  if (n + more + 4 !== b.length || d.getUint32(n + more) !== Number(crc(b.subarray(0, -4), 32, 0x506c6163n))) return null;
  const got = fromLayers({ core: b.slice(6, 6 + size), view: b.slice(6 + size, v), ...(n > v ? { edits: b.slice(v, n) } : {}) });
  if (!got || !more) return got;
  const data = attempt(() => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(n, n + more))) as unknown,
    cause => ({ kind: 'settings', cause } as const));
  if (!data.ok || !Array.isArray(data.value)) return null;
  const x: unknown[] = data.value, r = got.record;
  const [state, system, offset, turn, pivot, fov, cell, frame, editsBlob] = x;
  if (finite3(cell) && cell.every(Number.isSafeInteger) && typeof frame === 'string') {
    r.camera.cell = cell; r.camera.frame = frame;
  }
  if (typeof state === 'string' && /^#state=[\w-]+[\w=&.~-]*$/.test(state)) { r.state = state; got.missing = got.missing.filter(m => m !== 'settings'); }
  if (r.system && typeof r.system !== 'string') { const s = readSystem(system); if (s && s.seed === r.system.seed) r.system = s; }
  if (finite3(offset)) r.camera.offset = offset; if (finite3(pivot)) r.camera.pivot = pivot;
  if (Array.isArray(turn) && turn.length === 4 && turn.every(Number.isFinite) && Math.abs(Math.hypot(...turn as number[]) - 1) < 1e-6) r.camera.turn = turn as PlaceCamera['turn'];
  if (typeof fov === 'number' && fov > 0 && fov < 180) r.camera.fov = fov;
  if (editsBlob && typeof editsBlob === 'object' && !Array.isArray(editsBlob)) {
    const eb = editsBlob as { changes?: unknown; tiles?: unknown };
    if (Array.isArray(eb.changes)) {
      const list = eb.changes.filter(soundChange).map(cloneChange);
      if (list.length) { r.changes = list; got.missing = got.missing.filter(m => m !== 'settings' && m !== 'edits'); }
    }
    if (Array.isArray(eb.tiles)) {
      const list = eb.tiles.map(deserializeGroundTile).filter((t): t is GroundTileDiff => !!t && !isZeroTile(t.deltas));
      if (list.length) { r.tiles = list; got.missing = got.missing.filter(m => m !== 'settings' && m !== 'edits'); }
    }
  }
  if (r.system && typeof r.system !== 'string') {
    r.system = withOld(r.system, system);
    if ('edits' in r.system) got.missing = got.missing.filter(m => m !== 'settings' && m !== 'edits');
  }
  return got;
}
export function readHash(text: string): ReadPlace | null { const b = linkBytes(text); return b ? readPlace(b) : null; }

const plain = (x: unknown) => JSON.stringify(x, (k, v: unknown) => k === 'seed' || k === 'qualityTier' || k === 'kpcPerUnit' ? undefined : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) : v);
function withOld(read: SavedSystem, from: unknown): SavedSystem {
  const edits = readEdits((from as { edits?: unknown } | null)?.edits);
  return Object.keys(edits).length ? { ...read, edits } as SavedSystem : read;
}
function changesInHash(hash: string): ChangeRecord[] {
  const at = hash.indexOf('&at=');
  if (at < 0 || hash.length > MOST_STATE) return [];
  const read = attempt(() => JSON.parse(atob(hash.slice(at + 4).replace(/-/g, '+').replace(/_/g, '/'))) as { changes?: unknown }, (): SaveFault => ({ kind: 'damaged file' }));
  return read.ok && Array.isArray(read.value?.changes) ? read.value.changes.filter(soundChange).map(cloneChange) : [];
}
const paramsOf = (id: string) => { const s = SCENARIO_BY_ID.get(id); return s && ensureParamDefaults(structuredClone(s.params)); };
const heightOf = (c: CameraState) => 360 / Math.PI * Math.atan(c.height / 2 / (cameraFocalPx(c) * (c.digitalZoom ?? 1)));
function addressOf(key: string): Address | null { const n = key.split('/').map(Number); return n.length > 4 && n.length < 10 && n.every(Number.isSafeInteger) && n[0]! > 5 && n[0]! < 13 ? { level: n[0]!, cell: [n[1]!, n[2]!, n[3]!], path: n.slice(4) } : null; }
const shares = (obs: PersistentGalaxyState['obs'], system?: SavedSystem | string) => { const out: Settings = {}, how = commonIn(obs), own = typeof system === 'object' ? commonIn(system).imagined : 0; setCommon(out, { ...how, imagined: Math.max(how.imagined, own) }); return out; };
/** `scene`: id of the scene that is open (session.activeScenario.id). `fov`: degrees across the height as drawn, where a film crops. `about`: id of the body turned about. Null for a hash that is none. */
export function fromSaved(v: SavedPlace, scene: string, o: { fov?: number; about?: string } = {}): PlaceRecord | null {
  if (!validMoment(v.moment)) return null;
  const about = o.about ?? v.about;
  const s = decodeStateFromHash(v.hash); if (!s?.camera || !s.params) return null;
  const c = s.camera, r = cameraRotationMatrix(c), mirror = c.winding < 0, orbit = (c.mode ?? 'orbit') === 'orbit', at = s.obs.universeAt ? addressOf(s.obs.universeAt) : null, was = paramsOf(scene);
  if (mirror) for (const i of [0, 3, 6]) r[i] = -r[i]!;
  const read = typeof v.system === 'string' ? undefined : readSystem(v.system);
  const system = typeof v.system === 'string' ? v.system === 'two-suns' || NAMED.test(v.system) ? v.system : undefined : read ? withOld(read, v.system) : undefined;
  const changes = v.changes ?? changesInHash(v.hash), old = typeof system === 'object' && 'edits' in system;
  const universe = v.universe !== undefined && v.universe !== USUAL_UNIVERSE ? { universe: v.universe } : {};
  return { world: WORLD, ...universe, ...shares(s.obs, system), scene: at ? { galaxy: at } : { id: scene, seed: s.params.seed }, ...system ? { system } : {}, ...!at && (!was || plain({ ...was, ...s.params }) !== plain(was)) || changes.length || old ? { changed: true } : {}, ...changes.length ? { changes } : {}, moment: BigInt(v.moment), state: v.hash,
    camera: { ...v.place && (system || v.place.cell) ? structuredClone(v.place) : { offset: [...cameraEye(c)] as Vector3 }, turn: mat3ToQuat(r), fov: o.fov ?? heightOf(c), mode: orbit ? 'orbit' : 'fly',
      ...v.walking ? { walking: true } : {}, ...c.freeZeroGFly ? { level: true } : {}, ...mirror ? { mirror } : {}, ...about !== undefined ? { about } : {}, ...orbit && !system ? { pivot: [...c.panGal] as Vector3 } : {} } };
}
export function toSaved(r: PlaceRecord, now: PersistentGalaxyState): Result<SavedPlace, PlaceFault> {
  const c = r.camera, rest = { ...r.universe !== undefined ? { universe: r.universe } : {}, ...r.system ? { system: r.system } : {}, moment: String(r.moment), ...c.frame !== undefined ? { place: { frame: c.frame, offset: c.offset, ...c.cell && { cell: c.cell } } } : {}, ...c.walking ? { walking: true } : {}, ...c.about !== undefined ? { about: c.about } : {}, ...r.changes?.length ? { changes: r.changes } : {} };
  if (r.state && decodeStateFromHash(r.state)) return succeeded({ hash: r.state, ...rest });
  const s: PersistentGalaxyState & { controls?: Record<string, unknown> } = structuredClone(now);
  const { width, height } = now.camera, focal = height / 2 / Math.tan(c.fov * Math.PI / 360), cam: CameraState = { ...defaultCamera(width, height), freeZeroGFly: !!c.level, winding: c.mirror ? -1 : 1 };
  const obs = s.obs;
  if (r.universe === undefined) delete obs.universeSeed;
  else obs.universeSeed = r.universe;
  setCommon(obs, commonIn(r));
  if ('galaxy' in r.scene) { obs.enableDeepField = true; obs.universeAt = galaxyKey(r.scene.galaxy); }
  else {
    const p = paramsOf(r.scene.id);
    if (!p) return failed({ kind: 'place', message: 'Not a scene of the engine' });
    s.params = { ...p, seed: r.scene.seed, qualityTier: now.params.qualityTier };
    s.controls = { ...s.controls, scenarioId: r.scene.id };
    delete obs.universeAt;
  }
  const m = matrix(c.turn), eye = c.offset, d = c.pivot && Math.hypot(...eye.map((x, i) => x - c.pivot![i]!));
  if (c.mode === 'orbit' && c.frame === undefined && c.pivot && d) {
    const inc = Math.atan2(Math.hypot(m[6]!, m[7]!), m[8]!), flat = Math.sin(inc) < 1e-9, az = flat ? Math.atan2(-m[1]!, m[0]!) : Math.atan2(m[6]!, m[7]!), pa = flat ? 0 : Math.atan2(m[2]!, -m[5]!), deg = 180 / Math.PI;
    Object.assign(cam, { mode: 'orbit', panGal: [...c.pivot], orbitDistance: d, inclDeg: inc * deg, azDeg: az * deg, paDeg: pa * deg, zoom: focal / (d * cam.baseScale256 * Math.min(width, height) / 256) });
  } else Object.assign(cam, { mode: 'fly', flyPos: c.frame === undefined ? [...eye] : [...(r.system && typeof r.system !== 'string' ? r.system.at : [0, 0, 0])], flyQuat: [...c.turn], fovYDeg: c.fov, flyBankRad: 0, flyVel: [0, 0, 0], goToFlight: null });
  s.camera = cam;
  return succeeded({ hash: encodeStateToHash(s, true), ...rest });
}
const matrix = (q: PlaceCamera['turn']) => cameraRotationMatrix({ ...defaultCamera(2, 2), mode: 'fly', flyQuat: q, winding: 1 });
export type { SceneAt };

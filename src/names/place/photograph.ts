import { validMoment } from '../../universe/time/clock';
import { MOST_STATE, WORLD } from './description/text';
import { cloneChange, soundChange, type ChangeRecord } from '../change/updates';
import { USUAL_UNIVERSE } from '../../core/random/universe';
import { decodeStateFromHash, encodeStateToHash } from '../../engine/render/frame/export';
import { SCENARIO_BY_ID } from '../../makers/cosmos/galaxy/presets/index';
import type { PersistentGalaxyState } from '../../engine/render/camera/persistent';
import { cameraEye, cameraFocalPx, cameraRotationMatrix, defaultCamera, type CameraState } from '../../engine/render/camera/flight/state';
import { mat3ToQuat } from '../../core/physics/frames/rotation';
import { ensureParamDefaults } from '../../engine/render/camera/defaults';
import { readSystem, type SavedSystem } from '../../session/star-systems/system';
import type { Address } from '../../universe/interface';
import { commonIn, setCommon, type Settings } from '../../universe/common';
import { galaxyKey, type Vector3 } from './where';
import { attempt, failed, succeeded, type Result } from '../../core/result';
import type { SaveFault } from '../saving/fault';
import { NAMED } from './description/format';
import type { PlaceFault } from './description/write';
import { withOld, type PlaceCamera, type PlaceRecord, type SavedPlace } from './index';

const plain = (x: unknown) => JSON.stringify(x, (k, v: unknown) => k === 'seed' || k === 'qualityTier' || k === 'kpcPerUnit' ? undefined : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) : v);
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

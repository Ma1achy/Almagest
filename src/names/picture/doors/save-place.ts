import { mat3ToQuat } from '../../../core/physics/frames/rotation';
import { USUAL_UNIVERSE } from '../../../core/random/universe';
import { attempt, failed, succeeded, type Result } from '../../../core/result';
import { cameraEye, cameraFocalPx, cameraRotationMatrix, defaultCamera, type CameraState } from '../../../engine/render/camera/flight/state';
import { HOME } from '../../../universe/address/home';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { commonIn, setCommon, type Settings } from '../../../universe/common';
import type { Address } from '../../../universe/interface';
import { seconds, toUnixMs, YEAR_S, type Moment } from '../../../universe/time/clock';
import { WORLD } from '../../place/description/text';
import type { PlaceCamera, PlaceRecord } from '../../place/index';
import { galaxyKey, type Vector3 } from '../../place/where';
import { SAVE_FORMAT } from '../../saving/format';
import type { SaveView, UniverseSave } from '../../saving/write';

const DEG = 180 / Math.PI;
const MAX_DATE_MS = 8.64e15;
const MAX_CALENDAR_YEARS = 9999;

export function encodeBase64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}

export function decodeBase64(text: string): Result<Uint8Array, { readonly kind: 'base64'; readonly message: string }> {
  const clean = text.replace(/^data:image\/[a-z+.-]+;base64,/i, '').replace(/\s+/g, '');
  if (!clean) return failed({ kind: 'base64', message: 'Give base64-encoded bytes' });
  const raw = attempt(() => atob(clean), () => ({ kind: 'base64' as const, message: 'Not valid base64 data' }));
  if (!raw.ok) return raw;
  const out = new Uint8Array(raw.value.length);
  for (let i = 0; i < raw.value.length; i++) out[i] = raw.value.charCodeAt(i);
  return succeeded(out);
}

export function parseGalaxyAddress(key: string): Address | null {
  const parts = key.split('/').map(Number);
  if (parts.length < 5 || parts.length > 9 || !parts.every(Number.isSafeInteger)) return null;
  const level = parts[0]!;
  if (level < 6 || level > 12) return null;
  return { level, cell: [parts[1]!, parts[2]!, parts[3]!], path: parts.slice(4) };
}

export function sceneFromAddress(address: string | null | undefined): PlaceRecord['scene'] {
  if (!address) return { galaxy: HOME };
  const parsed = placeParts(address);
  if (parsed.ok) {
    const galaxy = parseGalaxyAddress(parsed.value.galaxy);
    if (galaxy) return { galaxy };
  }
  const direct = parseGalaxyAddress(address);
  return { galaxy: direct ?? HOME };
}

export function addressFromSave(save: UniverseSave): string {
  const state = save.view?.state;
  if (state) {
    const direct = placeParts(state);
    if (direct.ok && parseGalaxyAddress(direct.value.galaxy)) return state;
    const saved = attempt(() => (JSON.parse(state) as { address?: unknown } | null)?.address, () => ({ kind: 'damaged camera state' }));
    if (saved.ok && typeof saved.value === 'string') {
      const place = placeParts(saved.value);
      if (place.ok && parseGalaxyAddress(place.value.galaxy)) return saved.value;
    }
  }
  const scene = save.view?.scene;
  if (scene && 'galaxy' in scene) {
    const galaxy = galaxyKey(scene.galaxy);
    return placeKey({ galaxy });
  }
  return placeKey({ galaxy: galaxyKey(HOME) });
}

export function cameraToPlace(camera: CameraState, about?: string): PlaceCamera {
  const rotation = cameraRotationMatrix(camera);
  const mirror = camera.winding < 0;
  if (mirror) for (const index of [0, 3, 6]) rotation[index] = -rotation[index]!;
  const orbit = (camera.mode ?? 'orbit') === 'orbit';
  const fov = Math.min(179, Math.max(0.01, 2 * DEG * Math.atan(camera.height / 2 / (cameraFocalPx(camera) * (camera.digitalZoom ?? 1)))));
  const place = camera.mode === 'fly' && camera.place ? camera.place.at : undefined;
  return {
    ...(place ? { frame: place.frame.id, cell: [...place.cell] as Vector3, offset: [...place.offset] as Vector3 } : { offset: [...cameraEye(camera)] as Vector3 }),
    turn: mat3ToQuat(rotation),
    fov,
    mode: orbit ? 'orbit' : 'fly',
    ...(camera.freeZeroGFly ? { level: true } : {}),
    ...(mirror ? { mirror: true } : {}),
    ...(about !== undefined ? { about } : {}),
    ...(orbit ? { pivot: [...camera.panGal] as Vector3 } : {}),
  };
}

export function placeToCamera(place: PlaceCamera, widthPx = 1280, heightPx = 720): CameraState {
  const cam: CameraState = {
    ...defaultCamera(widthPx, heightPx),
    freeZeroGFly: !!place.level,
    winding: place.mirror ? -1 : 1,
  };
  const focalPx = heightPx / 2 / Math.tan(place.fov * Math.PI / 360);
  const rotation = cameraRotationMatrix({ ...defaultCamera(2, 2), mode: 'fly', flyQuat: place.turn, winding: 1 });
  const eye = place.offset;
  const dist = place.pivot ? Math.hypot(eye[0] - place.pivot[0], eye[1] - place.pivot[1], eye[2] - place.pivot[2]) : 0;
  if (place.mode === 'orbit' && place.frame === undefined && place.pivot && dist > 0) {
    const incRad = Math.atan2(Math.hypot(rotation[6]!, rotation[7]!), rotation[8]!);
    const flat = Math.sin(incRad) < 1e-9;
    const azRad = flat ? Math.atan2(-rotation[1]!, rotation[0]!) : Math.atan2(rotation[6]!, rotation[7]!);
    const paRad = flat ? 0 : Math.atan2(rotation[2]!, -rotation[5]!);
    Object.assign(cam, {
      mode: 'orbit' as const,
      panGal: [...place.pivot] as Vector3,
      orbitDistance: dist,
      inclDeg: incRad * DEG,
      azDeg: azRad * DEG,
      paDeg: paRad * DEG,
      zoom: focalPx / (dist * cam.baseScale256 * Math.min(widthPx, heightPx) / 256),
    });
    return cam;
  }
  Object.assign(cam, {
    mode: 'fly' as const,
    flyPos: [...eye] as Vector3,
    flyQuat: [...place.turn] as PlaceCamera['turn'],
    fovYDeg: place.fov,
    flyBankRad: 0,
    flyVel: [0, 0, 0] as Vector3,
    goToFlight: null,
  });
  return cam;
}

export function placeFromSave(save: UniverseSave): PlaceRecord | null {
  if (!save.view) return null;
  const settings: Settings = {};
  setCommon(settings, commonIn(save));
  const camera = structuredClone(save.view.camera);
  if (camera.frame !== undefined && !save.view.system) {
    delete camera.frame;
    delete camera.cell;
  }
  const hasEdits = save.changes.length > 0 || save.tiles.length > 0;
  return {
    world: save.world ?? WORLD,
    ...(save.seed !== USUAL_UNIVERSE ? { universe: save.seed } : {}),
    ...settings,
    scene: structuredClone(save.view.scene),
    ...(save.view.system !== undefined ? { system: structuredClone(save.view.system) } : {}),
    camera,
    moment: save.moment,
    ...(hasEdits ? { changed: true } : {}),
    ...(save.view.state !== undefined ? { state: save.view.state } : {}),
    ...(save.changes.length ? { changes: structuredClone(save.changes) } : {}),
    ...(save.tiles.length ? { tiles: save.tiles.map(t => ({ ...t, address: structuredClone(t.address), deltas: new Int32Array(t.deltas) })) } : {}),
  };
}

export function saveFromPlace(record: PlaceRecord): UniverseSave {
  const settings: Settings = {};
  setCommon(settings, commonIn(record));
  const view: SaveView = {
    scene: structuredClone(record.scene),
    ...(record.system !== undefined ? { system: structuredClone(record.system) } : {}),
    camera: structuredClone(record.camera),
    ...(record.state !== undefined ? { state: record.state } : {}),
  };
  return {
    format: SAVE_FORMAT,
    world: record.world,
    seed: record.universe ?? USUAL_UNIVERSE,
    moment: record.moment,
    ...settings,
    view,
    changes: record.changes ? structuredClone(record.changes) : [],
    tiles: record.tiles ? record.tiles.map(t => ({ ...t, address: structuredClone(t.address), deltas: new Int32Array(t.deltas) })) : [],
  };
}

const pad2 = (value: number) => String(value).padStart(2, '0');

export function dateCaption(when: Moment): string {
  const sec = seconds(when);
  const years = sec / YEAR_S;
  if (Math.abs(years) <= MAX_CALENDAR_YEARS) {
    const ms = toUnixMs(when);
    if (Number.isFinite(ms) && Math.abs(ms) < MAX_DATE_MS) {
      const date = new Date(ms);
      const year = date.getUTCFullYear();
      if (year >= 1 && year <= 9999) {
        return `${String(year).padStart(4, '0')}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
      }
    }
  }
  const sign = years < 0 ? '-' : '';
  const absY = Math.abs(years);
  if (absY >= 1e9) return `${sign}${(absY / 1e9).toFixed(2)} GYR`;
  if (absY >= 1e6) return `${sign}${(absY / 1e6).toFixed(2)} MYR`;
  if (absY >= 1e3) return `${sign}${(absY / 1e3).toFixed(1)} KYR`;
  return `${sign}${absY.toFixed(1)} YR`;
}

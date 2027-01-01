import { howText } from '../../app/settings';
import { parseGalaxyAddress, placeToCamera } from '../../names/picture/doors/save-place';
import type { PlaceCamera } from '../../names/place/index';
import { galaxyKey, type Vector3 } from '../../names/place/where';
import type { SaveView, UniverseSave } from '../../names/saving/write';
import { readEye, type Eye } from '../../session/flight/eye';
import { eyeState } from '../../session/saving/view';
import { readSystem } from '../../session/star-systems/system';
import { compactSavedSystem } from '../../session/star-systems/compact';
import type { SavedWorldView } from '../../session/world-face';
import { placeParts } from '../../universe/address/place-key';
import { commonIn } from '../../universe/common';
import { validMoment } from '../../universe/time/clock';

const DEFAULT_FOV_DEG = 40;

function galaxyIn(at: string | null) {
  if (!at) return null;
  const direct = parseGalaxyAddress(at);
  if (direct) return direct;
  const parts = placeParts(at);
  return parts.ok ? parseGalaxyAddress(parts.value.galaxy) : null;
}

function cameraFromEye(eye: Eye): PlaceCamera {
  const { camera, position } = eye;
  const fov = camera.fovYDeg !== undefined && camera.fovYDeg > 0 && camera.fovYDeg < 180 ? camera.fovYDeg : DEFAULT_FOV_DEG;
  const mode = camera.mode === 'fly' ? 'fly' : 'orbit';
  return {
    ...(position ? { frame: position.frame, cell: [...position.cell] as Vector3 } : {}),
    offset: position?.offset ? [...position.offset] as Vector3 : [...(camera.flyPos ?? [0, 0, 0])] as Vector3,
    turn: [...(camera.flyQuat ?? [0, 0, 0, 1])] as PlaceCamera['turn'],
    fov,
    mode,
    ...(eye.walking ? { walking: true } : {}),
    ...(eye.about !== undefined ? { about: eye.about } : {}),
    ...(eye.walkMs !== undefined ? { walkMs: eye.walkMs } : {}),
    ...(camera.instrument ? { instrument: camera.instrument } : {}),
    ...(mode === 'orbit' && camera.panGal ? { pivot: [...camera.panGal] as Vector3 } : {}),
  };
}

export function viewOfSavedWorld(last?: SavedWorldView): { readonly moment: bigint; readonly view?: SaveView } {
  if (!last) return { moment: 0n };
  const params = new URLSearchParams(last.hash);
  const moment = validMoment(last.moment) ? BigInt(last.moment)
    : validMoment(params.get('time')) ? BigInt(params.get('time')!) : 0n;
  const at = params.get('at'), galaxy = galaxyIn(at);
  if (!galaxy) return { moment };
  const eye = readEye(params.get('eye'));
  const rawSystem = eye?.star?.system;
  const readSys = typeof rawSystem === 'string' ? rawSystem : readSystem(rawSystem) ?? undefined;
  const system = readSys && typeof readSys !== 'string' ? compactSavedSystem(readSys) : readSys;
  const state = eye ? eyeState(eye, system !== undefined) : at && at !== galaxyKey(galaxy) ? at : undefined;
  return {
    moment,
    view: {
      scene: { galaxy },
      ...(system !== undefined ? { system } : {}),
      camera: eye ? cameraFromEye(eye) : { offset: [0, 0, 0], turn: [0, 0, 0, 1], fov: DEFAULT_FOV_DEG, mode: 'orbit' },
      ...(state !== undefined ? { state } : {}),
    },
  };
}

const MADE_LAST_KEYS = ['at', 'time', 'eye'] as const;

export function compactMadeLast(view: SavedWorldView): SavedWorldView {
  const full = new URLSearchParams(view.hash);
  const kept = new URLSearchParams();
  for (const key of MADE_LAST_KEYS) {
    const value = full.get(key);
    if (value !== null) kept.set(key, value);
  }
  const { universe: _universe, ...rest } = view;
  void _universe;
  return { ...rest, hash: kept.toString() };
}

export interface SavedWorldViewOptions {
  readonly address?: string;
  readonly name?: string;
  readonly whenMs?: number;
  readonly widthPx?: number;
  readonly heightPx?: number;
  readonly includeChanges?: boolean;
}

function eyeFromSaveView(view: SaveView, widthPx?: number, heightPx?: number): Eye {
  const fromState = readEye(view.state ?? null);
  if (fromState) {
    const star = fromState.star && fromState.star.system === undefined && view.system !== undefined
      ? { ...fromState.star, system: view.system }
      : fromState.star;
    return {
      ...fromState,
      ...(star !== undefined ? { star } : {}),
      camera: { ...fromState.camera, ...(fromState.camera.instrument === undefined && view.camera.instrument ? { instrument: view.camera.instrument } : {}) },
      ...(fromState.walking === undefined && view.camera.walking ? { walking: true } : {}),
      ...(fromState.about === undefined && view.camera.about !== undefined ? { about: view.camera.about } : {}),
      ...(fromState.walkMs === undefined && view.camera.walkMs !== undefined ? { walkMs: view.camera.walkMs } : {}),
    };
  }
  const cam = placeToCamera(view.camera, widthPx, heightPx);
  const camera: Eye['camera'] = {
    mode: cam.mode,
    azDeg: cam.azDeg,
    inclDeg: cam.inclDeg,
    paDeg: cam.paDeg,
    orbitDistance: cam.orbitDistance,
    zoom: cam.zoom,
    panGal: cam.panGal,
    flyPos: cam.flyPos,
    flyQuat: cam.flyQuat,
    fovYDeg: cam.fovYDeg,
    flySpeed: cam.flySpeed,
    ...(cam.instrument ? { instrument: cam.instrument } : {}),
  };
  return {
    camera,
    ...(view.camera.walking ? { walking: true } : {}),
    ...(view.camera.about !== undefined ? { about: view.camera.about } : {}),
    ...(view.camera.walkMs !== undefined ? { walkMs: view.camera.walkMs } : {}),
    ...(view.system !== undefined ? { star: { system: view.system, body: view.camera.about ?? '' } } : {}),
    ...(view.camera.frame ? { position: { frame: view.camera.frame, cell: view.camera.cell ?? [0, 0, 0], offset: view.camera.offset } } : {}),
  };
}

export function savedWorldViewOf(save: UniverseSave, options: SavedWorldViewOptions = {}): SavedWorldView | undefined {
  if (!save.view && save.moment === 0n && !options.address) return undefined;
  const scene = save.view?.scene;
  const at = options.address ?? (scene && 'galaxy' in scene ? galaxyKey(scene.galaxy) : undefined);
  const query = new URLSearchParams({ seed: String(save.seed) });
  if (at) query.set('at', at);
  query.set('time', String(save.moment));
  if (save.view) query.set('eye', JSON.stringify(eyeFromSaveView(save.view, options.widthPx, options.heightPx)));
  const laws = howText(commonIn(save));
  if (laws) query.set('how', laws);
  if (save.start && save.start !== 'spiral') query.set('start', save.start);
  return {
    hash: query.toString(),
    universe: save.seed,
    moment: String(save.moment),
    name: options.name ?? at ?? '',
    when: options.whenMs ?? 0,
    ...(options.includeChanges && save.changes.length ? { changes: save.changes } : {}),
  };
}

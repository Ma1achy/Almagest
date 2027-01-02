import { type CameraState } from '../../engine/render/camera/flight/state';
import { screenRows } from '../../engine/render/camera/flight/orientation';
import { attempt, failed, succeeded, type Result } from '../../core/result';
import type { Moment } from '../../universe/time/clock';
import type { BareSession } from '../index';
import { compactSavedSystem } from '../star-systems/compact';
import { convert, type FramePosition, type Vec3 } from '../../core/physics/frames/coordinates';

const CAMERA = ['mode', 'azDeg', 'inclDeg', 'paDeg', 'orbitDistance', 'zoom', 'panGal', 'flyPos', 'flyQuat', 'fovYDeg', 'flySpeed', 'instrument'] as const;
type Held = Partial<Pick<CameraState, typeof CAMERA[number]>>;
export type EyePosition = Omit<FramePosition, 'frame'> & { frame: string };
export interface FlightStance {
  readonly walking?: boolean;
  readonly about?: string;
  readonly walkMs?: number;
}
export interface Eye extends FlightStance {
  position?: EyePosition;
  camera: Held;
  star?: { system?: unknown; body: string } & ({ at: Vec3; rows: number[] } | { at?: undefined; rows?: undefined });
}

export function eyeOf(session: BareSession): Eye {
  const { camera, travel } = session;
  const held = Object.fromEntries(CAMERA.flatMap(k => camera[k] === undefined ? [] : [[k, structuredClone(camera[k])]])) as Held;
  const place = camera.mode === 'fly' && camera.place;
  const position = place && place.flyPos.every((v, i) => v === camera.flyPos?.[i]) ?
    { frame: place.at.frame.id, cell: [...place.at.cell] as Vec3, offset: [...place.at.offset] as Vec3 } : undefined;
  const stance = session.readStance?.() ?? session.flightStance;
  const eye: Eye = {
    camera: held,
    ...position && { position },
    ...stance?.walking && { walking: true },
    ...stance?.about !== undefined && { about: stance.about },
    ...stance?.walkMs !== undefined && Number.isFinite(stance.walkMs) && stance.walkMs > 0 && { walkMs: stance.walkMs },
  };
  const design = travel?.stars.focus.design;
  const system = design ? { design: design.scene.frame.id } : travel?.stars.saved ? compactSavedSystem(travel.stars.saved) : undefined;
  if (!travel || !system) return eye;
  const { at, rows: seen } = travel.place(), rows = Array.from(screenRows(Float64Array.from(seen)));
  return { ...eye, star: { system, body: travel.target, at, rows } };
}

const numbers = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every(Number.isFinite);
export function readEye(text: string | null): Eye | undefined {
  if (!text) return undefined;
  const parsed = attempt(() => JSON.parse(text) as Eye, () => ({ kind: 'damaged file' }));
  const x = parsed.ok ? parsed.value : undefined;
  if (!x?.camera || typeof x.camera !== 'object') return undefined;
  const camera: Record<string, unknown> = {};
  for (const k of CAMERA) {
    const v: unknown = x.camera[k];
    if (k === 'orbitDistance' && !(typeof v === 'number' && v > 0)) continue;
    if (k === 'instrument' ? typeof v === 'string' && v.length < 64 : k === 'mode' ? v === 'orbit' || v === 'fly' : k === 'panGal' || k === 'flyPos' ? numbers(v, 3) : k === 'flyQuat' ? numbers(v, 4) : Number.isFinite(v)) camera[k] = v;
  }
  const p = x.position;
  const position = p && typeof p.frame === 'string' && numbers(p.cell, 3) &&
    p.cell.every(Number.isSafeInteger) && numbers(p.offset, 3) ? p : undefined;
  const walking = x.walking === true ? true : undefined;
  const about = typeof x.about === 'string' && x.about.length <= 32 ? x.about : undefined;
  const walkMs = typeof x.walkMs === 'number' && Number.isFinite(x.walkMs) && x.walkMs > 0 && x.walkMs <= 1000 ? x.walkMs : undefined;
  const eye: Eye = {
    camera,
    ...position && { position },
    ...walking && { walking },
    ...about !== undefined && { about },
    ...walkMs !== undefined && { walkMs },
  };
  if (!x.star) return eye;
  const { system } = x.star;
  if ((system !== undefined && (!system || typeof system !== 'object')) || !numbers(x.star.at, 3) || !numbers(x.star.rows, 9) || typeof x.star.body !== 'string') return eye;
  return { ...eye, star: { ...(system !== undefined ? { system } : {}), body: x.star.body, at: x.star.at, rows: x.star.rows } };
}

export function holdEye(session: BareSession, eye: Eye): void {
  if (session.travel && !eye.star) session.leave();
  if (eye.camera.mode === 'orbit' && eye.camera.zoom !== undefined) session.camera.orbitDistance = eye.camera.orbitDistance;
  Object.assign(session.camera, { instrument: undefined }, structuredClone(eye.camera), { place: undefined });
  const stance: FlightStance = {
    ...(eye.walking ? { walking: true } : {}),
    ...(eye.about !== undefined ? { about: eye.about } : {}),
    ...(eye.walkMs !== undefined ? { walkMs: eye.walkMs } : {}),
  };
  session.flightStance = stance;
  session.applyStance?.(stance);
  session.markDirty();
}

type EyeFault = { kind: 'saved star' | 'saved frame' | 'body'; message: string };

const UNREACHED: Readonly<Record<EyeFault['kind'], string>> = {
  'saved star': 'The star of the saved place cannot be shown at this date',
  'saved frame': 'The saved place cannot be found here',
  body: 'The world of the saved place is not in this system',
};
export interface Unreached { readonly says: string; readonly eye: Eye; readonly address: string; readonly moment: Moment }

// source: the coordinator, 2 January 2027, a place that cannot be reached never costs its save: it stays kept until the visitor goes somewhere by themselves
export async function visitEye(session: BareSession, eye: Eye): Promise<Result<void, EyeFault>> {
  const { address, clock: { now: moment } } = session;
  session.unreached = undefined;
  const reached = await reachEye(session, eye);
  if (reached.ok) return reached;
  if (reached.error.kind === 'saved star') session.leave();
  session.unreached = { says: UNREACHED[reached.error.kind] + '. Your save stays as it was', eye, address, moment };
  session.markDirty();
  return reached;
}

async function reachEye(session: BareSession, eye: Eye): Promise<Result<void, EyeFault>> {
  if (eye.star) {
    const travel = await session.visit(), { system, body, at, rows } = eye.star;
    if (system === undefined || !await travel.visitSaved(system)) return failed({ kind: 'saved star', message: 'The saved star does not stand at this time' });
    const dated = await travel.stars.ready;
    if (dated && !dated.ok) return failed({ kind: 'saved star', message: 'The saved star does not stand at this time' });
    if (body) {
      const choice = travel.choose(body);
      if (!choice.ok) return choice;
    }
    holdEye(session, eye);
    if (!eye.position && at && rows) {
      travel.put({ at, rows: Array.from(screenRows(Float64Array.from(rows))) });
      if (eye.camera.mode === 'orbit') holdEye(session, eye);
      return succeeded(undefined);
    }
  } else holdEye(session, eye);
  const saved = eye.position;
  if (!saved || eye.camera.mode !== 'fly') return succeeded(undefined);
  const frames = session.travel?.flightFrames() ?? session.flightFrames();
  let frame = frames.known.find(frame => frame.id === saved.frame);
  for (let parent = frames.scene.parent; !frame && parent; parent = parent.parent) if (parent.id === saved.frame) frame = parent;
  if (!frame || (!frame.cellSize && saved.cell.some(n => n !== 0))) return failed({ kind: 'saved frame', message: 'The saved camera frame is unavailable' });
  const at = { ...saved, frame }, flyPos = convert(at, frames.scene).offset;
  Object.assign(session.camera, { flyPos, place: { at, flyPos: [...flyPos] } });
  session.markDirty();
  return succeeded(undefined);
}

import { type CameraState } from '../../engine/render/camera/flight/state';
import { screenRows } from '../../engine/render/camera/flight/orientation';
import { attempt, failed, succeeded, type Result } from '../../core/result';
import type { BareSession } from '../index';
import { convert, type FramePosition, type Vec3 } from '../../core/physics/frames/coordinates';

const CAMERA = ['mode', 'azDeg', 'inclDeg', 'paDeg', 'orbitDistance', 'zoom', 'panGal', 'flyPos', 'flyQuat', 'fovYDeg', 'flySpeed', 'instrument'] as const;
type Held = Partial<Pick<CameraState, typeof CAMERA[number]>>;
export type EyePosition = Omit<FramePosition, 'frame'> & { frame: string };
export interface Eye {
  position?: EyePosition;
  camera: Held;
  star?: { system: unknown; body: string } & ({ at: Vec3; rows: number[] } | { at?: undefined; rows?: undefined });
}

export function eyeOf({ camera, travel }: BareSession): Eye {
  const held = Object.fromEntries(CAMERA.flatMap(k => camera[k] === undefined ? [] : [[k, structuredClone(camera[k])]])) as Held;
  const place = camera.mode === 'fly' && camera.place;
  const position = place && place.flyPos.every((v, i) => v === camera.flyPos?.[i]) ?
    { frame: place.at.frame.id, cell: [...place.at.cell] as Vec3, offset: [...place.at.offset] as Vec3 } : undefined;
  const eye: Eye = { camera: held, ...position && { position } };
  const design = travel?.stars.focus.design;
  const system = design ? { design: design.scene.frame.id } : travel?.stars.saved;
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
  const eye: Eye = { camera, ...position && { position } };
  if (!x.star) return eye;
  const { system } = x.star;
  if (!system || typeof system !== 'object' || !numbers(x.star.at, 3) || !numbers(x.star.rows, 9) || typeof x.star.body !== 'string') return eye;
  return { ...eye, star: { system, body: x.star.body, at: x.star.at, rows: x.star.rows } };
}

export function holdEye(session: BareSession, eye: Eye): void {
  if (session.travel && !eye.star) session.leave();
  if (eye.camera.mode === 'orbit' && eye.camera.zoom !== undefined) session.camera.orbitDistance = eye.camera.orbitDistance;
  Object.assign(session.camera, { instrument: undefined }, structuredClone(eye.camera), { place: undefined });
  session.markDirty();
}

type EyeFault = { kind: 'saved star' | 'saved frame' | 'body'; message: string };

export async function visitEye(session: BareSession, eye: Eye): Promise<Result<void, EyeFault>> {
  if (eye.star) {
    const travel = await session.visit(), { system, body, at, rows } = eye.star;
    if (!travel.visitSaved(system)) return failed({ kind: 'saved star', message: 'The saved star does not stand at this time' });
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

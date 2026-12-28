import { noteFault } from '../../core/workers/spawn';
import type { CameraState } from '../../engine/render/camera/flight/state';
import { attempt } from '../../core/result';
import type { BareSession } from '../../session/index';
import type { Vec3 } from '../../core/physics/frames/coordinates';

const CAMERA = ['mode', 'azDeg', 'inclDeg', 'paDeg', 'orbitDistance', 'zoom', 'panGal', 'flyPos', 'flyQuat', 'fovYDeg', 'flySpeed'] as const;
type Held = Partial<Pick<CameraState, typeof CAMERA[number]>>;
export interface Eye {
  camera: Held;
  star?: { system: unknown; body: string; at: Vec3; rows: number[] };
}

export function eyeOf({ camera, travel }: BareSession): Eye {
  const held = Object.fromEntries(CAMERA.flatMap(k => camera[k] === undefined ? [] : [[k, structuredClone(camera[k])]])) as Held;
  const system = travel?.stars.saved;
  if (!travel || !system) return { camera: held };
  const { at, rows } = travel.place();
  return { camera: held, star: { system, body: travel.target, at, rows } };
}

const numbers = (v: unknown, n: number) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);
export function readEye(text: string | null): Eye | undefined {
  if (!text) return undefined;
  const parsed = attempt(() => JSON.parse(text) as Eye, () => ({ kind: 'damaged file' }));
  const x = parsed.ok ? parsed.value : undefined;
  if (!x?.camera || typeof x.camera !== 'object') return undefined;
  const camera: Record<string, unknown> = {};
  for (const k of CAMERA) {
    const v: unknown = x.camera[k];
    if (k === 'orbitDistance' && !(typeof v === 'number' && v > 0)) continue;
    if (k === 'mode' ? v === 'orbit' || v === 'fly' : k === 'panGal' || k === 'flyPos' ? numbers(v, 3) : k === 'flyQuat' ? numbers(v, 4) : Number.isFinite(v)) camera[k] = v;
  }
  if (!x.star) return { camera };
  const { system } = x.star;
  if (!system || typeof system !== 'object' || !numbers(x.star.at, 3) || !numbers(x.star.rows, 9) || typeof x.star.body !== 'string') return { camera };
  return { camera, star: { system, body: x.star.body, at: x.star.at, rows: x.star.rows } };
}

export function holdEye(session: BareSession, eye: Eye): void {
  if (session.travel && !eye.star) session.leave();
  if (eye.camera.mode === 'orbit' && eye.camera.zoom !== undefined) session.camera.orbitDistance = eye.camera.orbitDistance;
  Object.assign(session.camera, structuredClone(eye.camera), { place: undefined });
  session.markDirty();
}

export async function visitEye(session: BareSession, eye: Eye): Promise<void> {
  if (!eye.star) return;
  const travel = await session.visit(), { system, body, at, rows } = eye.star;
  if (!travel.visitSaved(system)) return;
  if (body) {
    const choice = travel.choose(body);
    if (!choice.ok) { noteFault(choice.error.message, body); return; }
  }
  Object.assign(session.camera, structuredClone(eye.camera), { place: undefined });
  travel.put({ at, rows });
}

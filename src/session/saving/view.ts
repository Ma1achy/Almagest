import { attempt, failed, succeeded, type Result } from '../../core/result';
import type { SaveView } from '../../names/saving/write';
import type { AnswerFault } from '../../universe/address/faces';
import { placeParts } from '../../universe/address/place-key';
import { readSight, writtenSight, type Sight } from '../../universe/time/sight';
import type { BareSession } from '../index';
import { eyeOf, readEye, type Eye } from '../flight/eye';
import { addressOf } from '../galaxy/scene';

export function savedView(session: BareSession, sight?: Sight): SaveView | undefined {
  const { address, camera } = session;
  if (!address) return undefined;
  const eye = eyeOf(session), position = eye.position;
  const state = sight && sight.mode !== 'everywhere'
    ? JSON.stringify({ ...eye, sight: writtenSight(sight) })
    : JSON.stringify(eye);
  return {
    scene: { galaxy: addressOf(address) },
    ...session.travel?.stars.saved && { system: session.travel.stars.saved },
    state,
    camera: {
      ...position && { frame: position.frame, cell: position.cell },
      offset: position?.offset ?? [...(camera.flyPos ?? [0, 0, 0])],
      turn: [...(camera.flyQuat ?? [0, 0, 0, 1])],
      fov: camera.fovYDeg ?? 40,
      mode: camera.mode === 'fly' ? 'fly' : 'orbit',
      ...camera.mode === 'orbit' && { pivot: [...camera.panGal] },
    },
  };
}

export function sightInView(view: SaveView | undefined): Result<Sight | undefined, AnswerFault> {
  if (!view?.state || placeParts(view.state).ok) return succeeded(undefined);
  const parsed = attempt((): unknown => JSON.parse(view.state!), () => ({ kind: 'outside-law' as const, law: '@saving.sight', says: 'Saved view state is not valid JSON' }));
  if (!parsed.ok) return parsed;
  if (!parsed.value || typeof parsed.value !== 'object' || !('sight' in parsed.value)) return succeeded(undefined);
  const raw = (parsed.value as { sight?: unknown }).sight;
  if (raw === undefined) return succeeded(undefined);
  if (typeof raw !== 'string') return failed({ kind: 'outside-law', law: '@saving.sight', says: 'Saved view sight must be a string' });
  const sight = readSight(raw);
  return sight.ok ? succeeded(sight.value) : failed({ kind: 'outside-law', law: '@saving.sight', says: sight.error.message });
}

export function eyeIn(view: SaveView): Eye {
  const eye = readEye(view.state ?? null);
  if (eye) return eye;
  const { camera } = view;
  return {
    camera: { mode: camera.mode, flyPos: camera.offset, flyQuat: camera.turn, fovYDeg: camera.fov,
      ...camera.pivot && { panGal: camera.pivot } },
    ...(view.system ? { star: { system: view.system, body: camera.about ?? '' } } : {}),
    ...(camera.frame ? { position: { frame: camera.frame, cell: camera.cell ?? [0, 0, 0], offset: camera.offset } } : {}),
  };
}

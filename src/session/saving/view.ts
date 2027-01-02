import { attempt, failed, succeeded, type Result } from '../../core/result';
import type { SaveView } from '../../names/saving/write';
import type { AnswerFault } from '../../universe/address/faces';
import { placeParts } from '../../universe/address/place-key';
import { readSight, type Sight } from '../../universe/time/sight';
import type { BareSession } from '../index';
import { eyeOf, readEye, type Eye } from '../flight/eye';
import { addressOf } from '../galaxy/address';
import { compactSavedSystem } from '../star-systems/compact';

export function eyeState(eye: Eye, hasSystem: boolean, address?: string): string {
  const star = eye.star && hasSystem && eye.star.system !== undefined
    ? { body: eye.star.body, ...(eye.star.at ? { at: eye.star.at, rows: eye.star.rows } : {}) }
    : eye.star;
  return JSON.stringify({
    ...eye,
    ...(star !== undefined ? { star } : {}),
    ...(address !== undefined ? { address } : {}),
  });
}

export function savedView(session: BareSession): SaveView | undefined {
  const { address, camera } = session;
  // source: OURS, a design is at home in a galaxy that is found only after it stands; until then its own name says where the view is
  const design = session.travel?.stars.focus.design, scene = address ? { galaxy: addressOf(address) } : design && { id: design.scene.frame.parent!.id, seed: design.seed };
  if (!scene) return undefined;
  const eye = eyeOf(session), position = eye.position;
  const system = !design && session.travel?.stars.saved
    ? compactSavedSystem(session.travel.stars.saved)
    : undefined;
  return {
    scene,
    ...(system !== undefined ? { system } : {}),
    state: eyeState(eye, system !== undefined),
    camera: {
      ...position && { frame: position.frame, cell: position.cell },
      offset: position?.offset ?? [...(camera.flyPos ?? [0, 0, 0])],
      turn: [...(camera.flyQuat ?? [0, 0, 0, 1])],
      fov: camera.fovYDeg ?? 40,
      mode: camera.mode === 'fly' ? 'fly' : 'orbit',
      ...eye.walking && { walking: true },
      ...eye.about !== undefined && { about: eye.about },
      ...eye.walkMs !== undefined && { walkMs: eye.walkMs },
      ...camera.instrument && { instrument: camera.instrument },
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
  const { camera } = view;
  const eye = readEye(view.state ?? null);
  if (eye) {
    const star = eye.star && eye.star.system === undefined && view.system !== undefined
      ? { ...eye.star, system: view.system }
      : eye.star;
    return {
      ...eye,
      ...(star !== undefined ? { star } : {}),
      camera: { ...eye.camera, ...(eye.camera.instrument === undefined && camera.instrument ? { instrument: camera.instrument } : {}) },
      ...(eye.walking === undefined && camera.walking ? { walking: true } : {}),
      ...(eye.about === undefined && camera.about !== undefined ? { about: camera.about } : {}),
      ...(eye.walkMs === undefined && camera.walkMs !== undefined ? { walkMs: camera.walkMs } : {}),
    };
  }
  return {
    camera: {
      mode: camera.mode, flyPos: camera.offset, flyQuat: camera.turn, fovYDeg: camera.fov,
      ...camera.pivot && { panGal: camera.pivot },
      ...camera.instrument && { instrument: camera.instrument },
    },
    ...(camera.walking ? { walking: true } : {}),
    ...(camera.about !== undefined ? { about: camera.about } : {}),
    ...(camera.walkMs !== undefined ? { walkMs: camera.walkMs } : {}),
    ...(view.system ? { star: { system: view.system, body: camera.about ?? '' } } : {}),
    ...(camera.frame ? { position: { frame: camera.frame, cell: camera.cell ?? [0, 0, 0], offset: camera.offset } } : {}),
  };
}

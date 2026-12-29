import type { SaveView } from '../../names/saving/write';
import type { BareSession } from '../index';
import { eyeOf, readEye, type Eye } from '../flight/eye';
import { addressOf } from '../galaxy/scene';

export function savedView(session: BareSession): SaveView | undefined {
  const { address, camera } = session;
  if (!address) return undefined;
  const eye = eyeOf(session), position = eye.position;
  return {
    scene: { galaxy: addressOf(address) },
    ...session.travel?.stars.saved && { system: session.travel.stars.saved },
    state: JSON.stringify(eye),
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

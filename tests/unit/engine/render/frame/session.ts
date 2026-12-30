import { broken } from '../../../../../src/core/result';
import type { CameraState } from '../../../../../src/engine/render/camera/flight/state';
import type { Opening } from '../../../../../src/engine/render/frame/choice';
import { BareSession } from '../../../../../src/session/index';
import { BareChanges } from '../../../../../src/session/saving/kept-changes';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { recording } from '../gpu/recording';

export function visitCanvas() {
  return recording<HTMLCanvasElement>({ addEventListener() {}, removeEventListener() {} });
}

export function sessionFor(seed: number, camera: CameraState, opening?: Pick<Opening, 'address' | 'params'>, canvas = visitCanvas()) {
  const session = new BareSession(canvas, { seed, at: null }, {}, message => broken(message), {
    store: null, tab: null, unixMs: () => 0, nowMs: () => 0,
  });
  if (opening) session.orbitIn({ params: opening.params, frame: { ...flightFrames(1).scene, id: opening.address } }, false);
  Object.assign(session.camera, camera);
  session.kept = new BareChanges(session, seed);
  return session;
}

import { cameraPlace, cameraRotationMatrix, type CameraState, type FlightFrames } from '../core/camera/state';
import { convert } from '../core/camera/frames';
import type { BareSession } from '../session/index';
import { seconds } from '../universe/time/clock';

/** Where an eye is, as data: what a page tells a hand that used it (tools/look/hand.mjs). */
export function placeReading(camera: CameraState, frames: FlightFrames) {
  const p = cameraPlace(camera, frames), r = cameraRotationMatrix(camera);
  return { frame: p.frame.id, unitPc: p.frame.unitPc, cell: [...p.cell], offset: [...p.offset], rows: [...r] };
}

export function barePlace(session: BareSession) {
  const { flat, travel } = session;
  const busy = !flat?.answer || !!flat.numbers.late;
  if (!flat?.answer) return { busy };
  const frames = session.flightFrames(), here = placeReading(session.camera, frames);
  // Metres from the eye to each body of the system that is open, nearest first.
  const stars = travel?.stars, eye = stars?.frame && convert(cameraPlace(session.camera, frames), stars.frame).offset;
  const near = eye && stars!.balls()!.map(b => ({ name: travel!.targets.find(t => t.id === b.id)?.name ?? b.id,
    distanceM: Math.hypot(b.position[0] - eye[0], b.position[1] - eye[1], b.position[2] - eye[2]) })).sort((a, b) => a.distanceM - b.distanceM).slice(0, 8);
  return { busy, ...here, clockS: seconds(session.clock.now), address: flat.answer.reading.eye.address, body: travel?.target || undefined, near };
}

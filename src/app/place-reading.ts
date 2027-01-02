import { cameraPlace, cameraRotationMatrix, type CameraState } from '../engine/render/camera/flight/state';
import { type FlightFrames } from '../core/physics/frames/flight';
import { convert } from '../core/physics/frames/coordinates';
import { addressOfVisit } from '../session/inquiry/visit-address';
import type { BareSession } from '../session/index';
import { pointerReading } from './views/point-reading';
import { buildName, buildVersion } from '../core/runtime/build';
import { seconds } from '../universe/time/clock';

export function placeReading(camera: CameraState, frames: FlightFrames) {
  const p = cameraPlace(camera, frames), r = cameraRotationMatrix(camera);
  return { frame: p.frame.id, unitPc: p.frame.unitPc, cell: [...p.cell], offset: [...p.offset], rows: [...r] };
}

export function barePlace(session: BareSession) {
  const { flat, travel } = session;
  const busy = !flat?.answer || !!flat.numbers.late;
  if (!flat?.answer) return { busy };
  const frames = session.flightFrames(), here = placeReading(session.camera, frames);
  const stars = travel?.stars, eye = stars?.frame && convert(cameraPlace(session.camera, frames), stars.frame).offset;
  const near = eye && stars!.balls()!.map(b => ({ name: travel!.targets.find(t => t.id === b.id)?.name ?? b.id,
    distanceM: Math.hypot(b.position[0] - eye[0], b.position[1] - eye[1], b.position[2] - eye[2]) })).sort((a, b) => a.distanceM - b.distanceM).slice(0, 8);
  const under = pointerReading.get(session);
  const settings = { view: session.debug.system ?? 'none', widthPx: session.camera.width, heightPx: session.camera.height };
  const build = buildName() === 'Development' ? 'local ' + buildVersion() : 'published ' + buildVersion();
  return { busy, build, settings, pictureFrame: flat.host.stats.frame, moment: String(session.clock.now), ...here, ...under && { under: { address: under.address, moment: String(under.moment), name: under.name, tags: under.tags, numbers: under.numbers } }, clockS: seconds(session.clock.now), address: travel?.stars.focus.design ? addressOfVisit(session) : flat.answer.reading.eye.address, body: travel?.target || undefined, near };
}

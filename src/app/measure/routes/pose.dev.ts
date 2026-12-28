import { convert, convertVector, positionAt, UNIVERSE_CELL_PC, type Frame, type Vec3 } from '../../../core/physics/frames/coordinates';
import { defaultCamera, type CameraState } from '../../../engine/render/camera/flight/state';
import { mat3ToQuat } from '../../../core/physics/frames/rotation';
import { type FlightFrames } from '../../../core/physics/frames/flight';
import { succeeded } from '../../../core/result';
import { along, cross, mul, unit } from '../../../engine/simulate/solid/geometry/vec';
import { AU_M } from '../../../engine/simulate/worlds/scene';
import { directionFromLatLon } from '../../../makers/built/ways/ground-sample';
import { unusable } from '../../../session/agent-tools/answer';
import { cameraAt, MOVES } from '../bench/scenes.dev';
import type { UniversePlace } from './places.dev';

const radians = (degrees: number) => degrees * Math.PI / 180;
const direction = (lat: number, lon: number): Vec3 => [...directionFromLatLon(radians(lat), radians(lon))];
const polar: Vec3 = [0, 0, 1];

export function poses(place: UniversePlace, frames: FlightFrames, widthPx: number, heightPx: number, originHeightM = 0) {
  const { view } = place;
  const camera = defaultCamera(widthPx, heightPx);
  const { scene } = frames;
  const fly = (frame: Frame, eye: Vec3, back: Vec3, up = polar): CameraState => {
    const at = positionAt(frame, eye), flyPos = convert(at, scene).offset;
    const right = unit(cross(back, up)), down = cross(back, right);
    const rows = [right, down, back].flatMap(v => unit(convertVector(v, frame, scene)));
    return { ...camera, mode: 'fly', flyPos, place: { at, flyPos }, flyQuat: mat3ToQuat(rows) };
  };
  let alongPath: (fraction: number) => CameraState;
  if (view.kind === 'orbit') {
    const from = { ...camera, inclDeg: view.inclDeg, azDeg: view.azDeg, zoom: view.zoom };
    const to = { ...camera, inclDeg: view.toInclDeg, azDeg: view.toAzDeg, zoom: view.toZoom };
    return succeeded((move: 'rest' | 'travel', i: number) => cameraAt(move, i, from, to, from));
  }
  camera.fovYDeg = view.fov;
  if (view.kind === 'cluster') {
    const back = unit(mul([...view.lookDir], -1));
    const distance = (mpc: number) => mpc * UNIVERSE_CELL_PC / scene.unitPc;
    alongPath = t => fly(scene, mul(back, distance(view.startMpc + t * (view.endMpc - view.startMpc))), back);
  } else if (view.kind === 'disc') {
    alongPath = t => {
      const angle = t * view.sweepRad;
      const eye: Vec3 = [view.radiusRd * Math.cos(angle), view.radiusRd * Math.sin(angle), view.height];
      return fly(scene, eye, unit(eye));
    };
  } else if (view.kind === 'system') {
    const frame = frames.known.find(f => f.id === 'system-' + place.where.star!.seed);
    if (!frame) return unusable('The star frame did not open at ' + place.number);
    alongPath = t => {
      const back = direction(view.elevDeg, t * view.sweepDeg);
      return fly(frame, mul(back, view.distAu * AU_M), back);
    };
  } else {
    const body = frames.solid?.find(b => b.frame.id === 'system-' + place.where.star!.seed + '/' + view.body);
    if (!body) return unusable('No body frame at ' + place.number);
    if (view.kind === 'planet') {
      alongPath = t => {
        const back = direction(0, t * view.sweepDeg);
        return fly(body.frame, mul(back, (1 + view.altitudeRadii) * body.radius), back);
      };
    } else {
      const origin = direction(view.lat, view.lon), east = unit(cross(polar, origin));
      const distanceM = view.kind === 'ground' ? view.distanceM : view.walkM;
      const heightM = view.kind === 'ground' ? view.altitudeM : view.eyeHeightM;
      const pitch = view.kind === 'ground' ? radians(view.pitchDownDeg) : 0;
      alongPath = t => {
        const up = unit(along(origin, east, distanceM * t / body.radius));
        const ahead = unit(cross(polar, up));
        const pan = view.kind === 'plants' ? radians(view.panDeg * t) : 0;
        const path = along(mul(ahead, Math.cos(pan)), cross(up, ahead), Math.sin(pan));
        const back = along(mul(path, -Math.cos(pitch)), up, Math.sin(pitch));
        return fly(body.ground, mul(up, body.radius + originHeightM + heightM), back, up);
      };
    }
  }
  const first = alongPath(0);
  return succeeded((move: 'rest' | 'travel', i: number) => cameraAt(move, i, first, first, first, MOVES[move].frames, alongPath));
}

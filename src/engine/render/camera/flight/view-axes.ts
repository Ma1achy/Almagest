import { cameraPlace, cameraRotationMatrix, type CameraState } from './state';
import { mat3ToQuat } from '../../../../core/physics/frames/rotation';
import { type FlightFrames } from '../../../../core/physics/frames/flight';
import { convert, convertVector, positionAt, sameFrame, type Frame, type Vec3 } from '../../../../core/physics/frames/coordinates';

export function viewAxes(camera: CameraState, frames: FlightFrames, to: Frame): Vec3[] {
  const rows = cameraRotationMatrix(camera);
  return [0, 3, 6].map(k => {
    const v = convertVector([rows[k]!, rows[k + 1]!, rows[k + 2]!], frames.scene, to), l = Math.hypot(...v);
    return [v[0] / l, v[1] / l, v[2] / l];
  });
}

export function cameraIn(camera: CameraState, frames: FlightFrames, to: Frame): CameraState {
  if (sameFrame(frames.scene, to)) return camera;
  const at = cameraPlace(camera, frames), flyPos = convert(at, to).offset;
  const aim = camera.lock
    ? convert(camera.lock.target, to).offset
    : camera.aim
      ? convert(positionAt(frames.scene, camera.aim), to).offset
      : undefined;
  return { ...camera, mode: 'fly', winding: 1, aim, flyPos, place: { at, flyPos: [...flyPos] }, flyQuat: mat3ToQuat(viewAxes(camera, frames, to).flat()) };
}

import { cameraPlace, cameraRotationMatrix, mat3ToQuat, type CameraState, type FlightFrames } from './camera';
import { convert, convertVector, sameFrame, type Frame, type Vec3 } from './frames';

export function viewAxes(camera: CameraState, frames: FlightFrames, to: Frame): Vec3[] {
  const rows = cameraRotationMatrix(camera);
  return [0, 3, 6].map(k => {
    const v = convertVector([rows[k]!, rows[k + 1]!, rows[k + 2]!], frames.scene, to), l = Math.hypot(...v);
    return [v[0] / l, v[1] / l, v[2] / l];
  });
}

/** The same view, told on the axes of another frame: for whoever holds its things in that frame alone. */
export function cameraIn(camera: CameraState, frames: FlightFrames, to: Frame): CameraState {
  if (sameFrame(frames.scene, to)) return camera;
  const at = cameraPlace(camera, frames), flyPos = convert(at, to).offset;
  return { ...camera, mode: 'fly', winding: 1, aim: undefined, flyPos, place: { at, flyPos: [...flyPos] }, flyQuat: mat3ToQuat(viewAxes(camera, frames, to).flat()) };
}

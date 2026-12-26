import { cameraRotationMatrix, type CameraState, type FlightFrames } from './camera';
import { convertVector, type Frame, type Vec3 } from './frames';

export function viewAxes(camera: CameraState, frames: FlightFrames, to: Frame): Vec3[] {
  const rows = cameraRotationMatrix(camera);
  return [0, 3, 6].map(k => {
    const v = convertVector([rows[k]!, rows[k + 1]!, rows[k + 2]!], frames.scene, to), l = Math.hypot(...v);
    return [v[0] / l, v[1] / l, v[2] / l];
  });
}

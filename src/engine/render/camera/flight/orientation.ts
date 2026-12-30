import { mat3ToQuat, quatToRowMajorCam } from '../../../../core/physics/frames/rotation';
import { cross, magnitude, scale, unit, type Quat, type Vector3 } from '../../../../core/math/vec';

export type CameraRows = [right: Vector3, down: Vector3, back: Vector3];

export function facingRows(ahead: Vector3, up: Vector3): CameraRows {
  const back = scale(unit(ahead), -1);
  let right = cross(up, back);
  if (magnitude(right) < 1e-6 * (magnitude(up) || 1)) {
    right = cross(Math.abs(back[2]) < .9 ? [0, 0, 1] : [1, 0, 0], back);
  }
  right = unit(right);
  return [right, cross(right, back), back];
}

export const CAMERA_FRONT_FACE = 'cw';

export function screenRows(rotation: Float64Array): Float64Array {
  for (let i = 0; i < 3; i++) rotation[i] = -rotation[i]!;
  return rotation;
}

export const cameraRowsFromQuaternion = (orientation: Quat) => screenRows(quatToRowMajorCam(orientation));

export function cameraQuaternionFromRows(rows: ArrayLike<number>): Quat {
  return mat3ToQuat(screenRows(Float64Array.from(rows)));
}

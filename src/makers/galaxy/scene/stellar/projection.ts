import { cameraFrame, type CameraState } from '../../../../core/camera/state';

export function smooth(t: number) {
  t = Math.min(1, Math.max(0, t));
  return t * t * (3 - 2 * t);
}
export function projectedFraction(camera: CameraState) {
  return smooth(cameraFrame({ ...camera, aim: undefined }).shift / 12);
}

export const FIELD_CAP = 65536;

import type { Degrees } from '../../../../core/units';
import { cameraFocalPx, type CameraState } from './state';

export function flightLens(camera: CameraState, lensDeg?: Degrees): CameraState {
  const framing = { ...camera, mode: 'fly' as const, fovYDeg: lensDeg ?? camera.fovYDeg };
  if (lensDeg !== undefined && framing.sensorShortMm && framing.focalLength_mm) {
    const requestedPx = cameraFocalPx({ ...framing, sensorShortMm: undefined });
    framing.framingCrop = (framing.framingCrop ?? 1) * requestedPx / cameraFocalPx(framing);
  }
  return framing;
}

import { cameraFocalPx, cameraScalePx, defaultCamera, type CameraState } from '../../core/camera';

// source: makers/galaxy/subsystems/camera-starfield.ts, outer disc in galaxy frame units
export const STELLAR_RADIUS = 4.4;

// source: bare page framing, the stellar diameter spans half the short side
export function galaxyDistance(camera: CameraState) {
  return 4 * STELLAR_RADIUS * cameraFocalPx(camera) / Math.min(camera.width, camera.height);
}

export function bareCamera() {
  const camera = defaultCamera();
  // source: owner's opening view, 50 degrees high and 50 degrees from the pole
  camera.inclDeg = camera.fovYDeg = 50;
  const lens = { ...camera, mode: 'fly' as const };
  camera.orbitDistance = galaxyDistance(lens);
  camera.zoom *= cameraFocalPx(lens) / (cameraScalePx(camera) * camera.orbitDistance);
  return camera;
}

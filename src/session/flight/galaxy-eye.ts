import { cameraFocalPx, cameraScalePx, defaultCamera, type CameraState } from '../../engine/render/camera/flight/state';


// source: e0d9805e3 renderer-session.ts defaultSessionState and core/camera.ts cameraScalePx: 36 px a length of the scene in 256, zoomed by .68
const OPENING_SHARE = 36 / 256 * 0.68;

export function galaxyDistance(camera: CameraState) {
  return cameraFocalPx(camera) / (OPENING_SHARE * Math.min(camera.width, camera.height));
}

export function bareCamera(width?: number, height?: number) {
  const camera = defaultCamera(width, height);
  // source: owner's opening view, 50 degrees high and 50 degrees from the pole
  camera.inclDeg = camera.fovYDeg = 50;
  const lens = { ...camera, mode: 'fly' as const };
  camera.orbitDistance = galaxyDistance(lens);
  camera.zoom *= cameraFocalPx(lens) / (cameraScalePx(camera) * camera.orbitDistance);
  return camera;
}

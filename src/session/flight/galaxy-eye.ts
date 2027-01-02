import { cameraFocalPx, cameraScalePx, defaultCamera, type CameraState } from '../../engine/render/camera/flight/state';


// source: OURS, a galaxy fills the picture as in the pictures of cloud/galaxy-real: 36 px a length of the scene in 256, core/camera.ts cameraScalePx, zoomed by 1.43
const OPENING_SHARE = 36 / 256 * 1.43;

export function galaxyDistance(camera: CameraState) {
  return cameraFocalPx(camera) / (OPENING_SHARE * Math.min(camera.width, camera.height));
}

export function bareCamera(width?: number, height?: number) {
  const camera = defaultCamera(width, height);
  // source: owner's opening view, 50 degrees high; the tilt of the pictures of cloud/galaxy-real, 35 to 40 degrees
  camera.fovYDeg = 50;
  camera.inclDeg = 38;
  const lens = { ...camera, mode: 'fly' as const };
  camera.orbitDistance = galaxyDistance(lens);
  camera.zoom *= cameraFocalPx(lens) / (cameraScalePx(camera) * camera.orbitDistance);
  return camera;
}

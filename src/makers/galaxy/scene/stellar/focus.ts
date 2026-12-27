import { cameraFocalPx, cameraFrame, cameraRotationMatrix, type CameraState } from '../../../../core/camera/state';
import { smoothstep01 } from '../../../../core/math/smooth';

// source: the untapered radial support of a camera-starfield level, in cell widths.
export const CORE_CELLS = 1.16;

export function stellarFocus(camera: CameraState, distanceToGalaxy: number) {
  const { eye, axial } = cameraFrame(camera);
  const z = cameraRotationMatrix(camera)[8]!;
  const tOrigin = Math.max(0, axial);
  const plane = Math.max(0, eye[2] / (z || 1));
  const tRayTarget = tOrigin + smoothstep01(.05, .35, Math.abs(z)) * (plane - tOrigin);
  const halfDiagonal = .5 * Math.hypot(camera.width, camera.height) / cameraFocalPx(camera);
  const focus = (cellSize: number) => {
    // source: stellarLevels' transition from an eye-centred shell to the disc intersection.
    const fraction = smoothstep01(1.15 * cellSize, 2.4 * cellSize, distanceToGalaxy);
    const tFocus = fraction * tRayTarget;
    // source: perspective projection. The corner at range d is d tan(theta) from the axis.
    const coverage = (distance: number) => 1 - smoothstep01(0, CORE_CELLS, fraction * distance * halfDiagonal / cellSize);
    return { tFocus, coverage };
  };
  return { tOrigin, tRayTarget, focus };
}

import { cameraEye, cameraFrame, projectionShift, cameraRotationMatrix, cameraViewKey, cameraFocalPx, type CameraState } from './state';
import { smooth } from '../../../../makers/cosmos/galaxy/scene/stellar/projection';
import type { StellarView } from '../../../../makers/cosmos/galaxy/scene/stellar/view';

export function stellarView(camera: CameraState): StellarView {
  return {
    ...cameraFrame(camera),
    rotation: cameraRotationMatrix(camera),
    focalPx: cameraFocalPx(camera),
    widthPx: camera.width,
    heightPx: camera.height,
    nearClip: camera.nearClip,
    key: cameraViewKey(camera),
  };
}

export function projectedFraction(camera: CameraState) {
  return smooth(projectionShift(Math.hypot(...cameraEye(camera))) / 12);
}

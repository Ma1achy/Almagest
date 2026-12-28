import { expect, it } from 'vitest';
import { cameraFocalPx, cameraFrame, cameraRotationMatrix, cameraViewKey, defaultCamera } from '../../../../../../src/engine/render/camera/flight/state';
import { stellarView } from '../../../../../../src/engine/render/camera/flight/stellar';

it('gives the stars the aimed origin and the full precision eye independently of later motion', () => {
  const camera = defaultCamera(780, 430);
  camera.mode = 'fly';
  camera.flyPos = [4, -2, 12];
  camera.flyQuat = [0, 0, 0, 1];
  camera.aim = [4, -2, 0];
  const view = stellarView(camera);
  expect(view).toEqual({
    ...cameraFrame(camera), rotation: cameraRotationMatrix(camera), focalPx: cameraFocalPx(camera),
    widthPx: 780, heightPx: 430, nearClip: camera.nearClip, key: cameraViewKey(camera),
  });
  expect(view.origin).toEqual(camera.aim);
  expect(view.eye).toEqual([4, -2, 12]);
  camera.flyPos = [8, 0, 0];
  expect(view.eye).toEqual([4, -2, 12]);
});

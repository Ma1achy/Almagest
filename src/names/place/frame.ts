import { cameraEye } from '../../core/camera/state';
import { decodeStateFromHash } from '../../engine/frame/export';
import type { PlaceCamera, PlaceRecord } from './index';

export function positionInCore({ camera, state }: PlaceRecord): Pick<PlaceCamera, 'frame' | 'offset'> {
  if (camera.frame === 'scene') return { offset: camera.offset };
  if (camera.frame !== 'universe') return camera;
  const scene = state && decodeStateFromHash(state);
  if (!scene || !scene.camera) throw new RangeError('A universe cell needs the camera in scene units');
  return { offset: cameraEye(scene.camera) };
}

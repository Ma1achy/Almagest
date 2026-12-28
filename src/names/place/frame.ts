import { failed, succeeded, type Result } from '../../core/result';
import { cameraEye } from '../../engine/render/camera/flight/state';
import { decodeStateFromHash } from '../../engine/render/frame/export';
import type { PlaceCamera, PlaceRecord } from './index';

export function positionInCore({ camera, state }: PlaceRecord): Result<Pick<PlaceCamera, 'frame' | 'offset'>, { kind: 'camera'; message: string }> {
  if (camera.frame === 'scene' || camera.frame?.startsWith('scene@')) return succeeded({ offset: camera.offset });
  if (camera.frame && /^(?:two-suns|young-disc|fed-hole)@/.test(camera.frame)) {
    const [name, ...parts] = camera.frame.split('/');
    return succeeded({ offset: camera.offset, frame: [name!.split('@')[0], ...parts].join('/') });
  }
  if (camera.frame !== 'universe') return succeeded(camera);
  const scene = state && decodeStateFromHash(state);
  if (!scene || !scene.camera) return failed({ kind: 'camera', message: 'A universe cell needs the camera in scene units' });
  return succeeded({ offset: cameraEye(scene.camera) });
}

import type { BodyScene } from './scene';
import { type CameraState, type FlightFrames, cameraPlace } from '../../core/camera';
import type { V3 } from '../../core/sunlight';
import { sameFrame, commonFrame, convert } from '../../core/frames';
import { viewAxes } from '../../core/view-axes';
import { each } from '../../core/components';

export function fromEye(scene: BodyScene, camera: CameraState, frames: FlightFrames): (p: V3) => V3 {
  const at = cameraPlace(camera, frames), home = sameFrame(commonFrame(at.frame, scene.frame), scene.frame) ? at.frame : scene.frame, eye = convert(at, home).offset, axes = viewAxes(camera, frames, home);
  return p => { const q = convert({ frame: scene.frame, cell: [0, 0, 0], offset: p }, home).offset, v = each(i => (q[i]! - eye[i]!) / 1e3); return each(k => axes[k]![0] * v[0] + axes[k]![1] * v[1] + axes[k]![2] * v[2]); };
}

import { cameraFocalPx, cameraFrame, cameraRotationMatrix, type CameraState } from '../../../../../../src/engine/render/camera/flight/state';
import type { Vec3 } from '../../../../../../src/core/physics/frames/coordinates';

export function rayMissPx(camera: CameraState, target: Vec3, px: number, py: number): number {
  const f = Math.fround;
  const rows = cameraRotationMatrix(camera);
  const { eye, origin, shift } = cameraFrame(camera);
  const focal = cameraFocalPx(camera);
  const depth = Math.hypot(...target.map((q, i) => q - eye[i]!));
  const x = f(px / f(focal)), y = f(py / f(focal));
  const error = [0, 1, 2].map(i => {
    const across = (scale: number) =>
      f(f(f(x * scale) * f(rows[i]!)) + f(f(y * scale) * f(rows[3 + i]!)));
    const direction = f(across(1) - f(rows[6 + i]!));
    const hit = f(across(f(shift)) + f(direction * f(depth - shift)));
    const exact = (px * rows[i]! + py * rows[3 + i]!) * depth / focal;
    return hit + (origin[i]! - target[i]!) - exact;
  });
  const project = (start: number) => error.reduce((sum, d, i) => sum + d * rows[start + i]!, 0);
  return Math.hypot(project(0), project(3)) * focal / depth;
}

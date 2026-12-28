import { mat3ToQuat } from '../../core/physics/frames/rotation';
import { type CameraState } from '../../engine/render/camera/flight/state';

export function armPose(): Partial<CameraState> {
  const camera: Partial<CameraState> = {fovYDeg:55};
  camera.flyPos = [1.05, -1.55, 0.28];
  const lookAt: [number, number, number] = [-0.1, 0.12, 0.0];
  const fx = lookAt[0] - camera.flyPos[0];
  const fy = lookAt[1] - camera.flyPos[1];
  const fz = lookAt[2] - camera.flyPos[2];
  const fn = Math.hypot(fx, fy, fz);
  const bx = -fx / fn;
  const by = -fy / fn;
  const bz = -fz / fn;
  let rx = by;
  let ry = -bx;
  let rz = 0;
  const rn = Math.max(Math.hypot(rx, ry, rz), 1e-6);
  rx /= rn;
  ry /= rn;
  rz /= rn;
  const dx = by * rz - bz * ry;
  const dy = bz * rx - bx * rz;
  const dz = bx * ry - by * rx;
  camera.flyQuat = mat3ToQuat(new Float32Array([rx, ry, rz, dx, dy, dz, bx, by, bz]));
  camera.flyBankRad = 0;
  camera.mode = 'fly';
  return camera;
}

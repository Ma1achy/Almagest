import { cameraFrame, cameraRefOrigin, cameraRotationMatrix, type CameraState } from '../camera/state';

/** Depth bounds in rebased view coordinates, clipped at the entrance pupil. */
export function computeSharedViewDepthSlabs(
  cam: CameraState,
  boundsXy = 4.5,
  boundsZ = 0.6,
): [number, number, number, number] {
  const r = cameraRotationMatrix(cam);
  const r20 = r[6] ?? 0;
  const r21 = r[7] ?? 0;
  const r22 = r[8] ?? 1;
  const orig = cameraRefOrigin(cam);
  const px = orig[0] ?? 0;
  const py = orig[1] ?? 0;
  const pz = orig[2] ?? 0;

  let zMax = -Infinity;
  let zMin = Infinity;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const dx = sx * boundsXy - px;
        const dy = sy * boundsXy - py;
        const dz = sz * boundsZ - pz;
        const zv = r20 * dx + r21 * dy + r22 * dz;
        if (zv > zMax) zMax = zv;
        if (zv < zMin) zMin = zv;
      }
    }
  }
  let s0 = zMax + 1e-3;
  let s4 = zMin - 1e-3;
  {
    const nearZ = cameraFrame(cam).shift - (cam.nearClip ?? .012);
    s0 = Math.min(s0, nearZ);
    if (s4 >= s0 - 0.05) {
      s4 = s0 - 1.0;
    }
  }
  const span = Math.max(s0 - s4, 1e-3);
  const dzSlab = span / 4;
  return [s0, s4, dzSlab, 1 / dzSlab];
}

import * as det from '../../../../../core/math/det';
import type { Vector3 } from '../../../../../core/math/vec';

export interface StellarView {
  eye: Vector3;
  origin: Vector3;
  shift: number;
  axial: number;
  rotation: Float64Array;
  focalPx: number;
  widthPx: number;
  heightPx: number;
  nearClip?: number;
  key: string;
}

export function stellarFrustum(sight: StellarView, past = 0) {
  const { rotation: r, origin, shift, focalPx } = sight;
  const halfX = sight.widthPx / 2, halfY = sight.heightPx / 2;
  const more = (half: number) => past ? focalPx * det.tan(Math.min(1.5, det.atan(half / focalPx) + past)) - half : 0;
  const moreX = more(halfX), moreY = more(halfY);
  return (x: number, y: number, z: number) => {
    const dx = x - origin[0], dy = y - origin[1], dz = z - origin[2];
    const depth = shift - (r[6]! * dx + r[7]! * dy + r[8]! * dz);
    if (depth <= 0) return false;
    const scale = focalPx / depth;
    const sx = (r[0]! * dx + r[1]! * dy + r[2]! * dz) * scale;
    const sy = (r[3]! * dx + r[4]! * dy + r[5]! * dz) * scale;
    return Math.abs(sx) <= halfX + moreX && Math.abs(sy) <= halfY + moreY;
  };
}

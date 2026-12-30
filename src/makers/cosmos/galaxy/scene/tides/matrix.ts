import type { Mat3 } from './map';
export function mul3(A: Mat3, B: Mat3, out: Mat3): Mat3 {
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] = A[r * 3]! * B[c]! + A[r * 3 + 1]! * B[3 + c]! + A[r * 3 + 2]! * B[6 + c]!;
    }
  }
  return out;
}

export function covarianceOf(R: Mat3, sx: number, sy: number, sz: number, out: Mat3): Mat3 {
  const v0 = sx * sx, v1 = sy * sy, v2 = sz * sz;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] = R[r * 3]! * v0 * R[c * 3]! + R[r * 3 + 1]! * v1 * R[c * 3 + 1]! + R[r * 3 + 2]! * v2 * R[c * 3 + 2]!;
    }
  }
  return out;
}
